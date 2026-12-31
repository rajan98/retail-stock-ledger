// The settlement engine: allocation of payments and credits (sources) to open bills, sales and opening balances
// (targets), the only writer of rsl_settlements and of targets' paid_total / balance_due / payment_status
// (spec modules/parties-and-ledger §2.5, spec 02 §5).
//
// Locking: the source (advisory lock, so parallel allocations of one source cannot exceed its amount) and then the
// target rows, always in SETTLEMENT_TARGET_TYPES and id order, so concurrent allocations cannot deadlock.
import "server-only";
import { and, asc, eq, gt, inArray, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";
import type { EntryView } from "@/core/auth/types";
import type { Db, DocStatus, EntryVisibility, Tx } from "@/core/db";
import { scopeEntryVisibility, scopeStore } from "@/core/db/scope";
import type { DocType } from "@/core/documents/types";
import { AppError } from "@/core/errors";
import { D, roundMoney, sum, type Decimal } from "@/core/money";
import { openingBalances, settlements } from "./schema";
import {
  SETTLEMENT_TARGET_TYPES,
  type OpenTarget,
  type PartyType,
  type PaymentStatus,
  type SettlementTargetType,
} from "./types";

export type SettlementContext = { orgId: string; storeId: string | null; userId: string | null };

/** A table of documents that can be settled. It needs these column properties, with the names used here. */
export type SettlementTargetTable = PgTable & {
  id: AnyPgColumn;
  orgId: AnyPgColumn;
  storeId: AnyPgColumn;
  status: AnyPgColumn;
  entryVisibility: AnyPgColumn;
  docNumber: AnyPgColumn;
  paidTotal: AnyPgColumn;
  balanceDue: AnyPgColumn;
  paymentStatus: AnyPgColumn;
  updatedBy: AnyPgColumn;
};

export type SettlementTarget = {
  table: SettlementTargetTable;
  /** Business date of the document. */
  date: AnyPgColumn;
  dueDate: AnyPgColumn | null;
  total: AnyPgColumn;
  /** The column holding the party id (and any condition on it), or null when this table never holds that type. */
  party: (partyType: PartyType) => { column: AnyPgColumn; where?: SQL } | null;
  /** Rows that can be settled at all. */
  where?: SQL;
};

/**
 * The settlement targets. To add one (P05 `purchase_bill`, P06 `sale`), import its table from "@/core/db/schema" and
 * add an entry here; nothing else changes. Example:
 * `purchase_bill: { table: purchaseBills, date: purchaseBills.billDate, dueDate: purchaseBills.dueDate,
 *  total: purchaseBills.grandTotal, party: (type) => (type === "supplier" ? { column: purchaseBills.supplierId } : null) }`.
 * Its `paid_total`, `balance_due` (= total when posted) and `payment_status` are then maintained only by this module.
 */
export const SETTLEMENT_TARGETS: Partial<Record<SettlementTargetType, SettlementTarget>> = {
  opening_balance: {
    table: openingBalances,
    date: openingBalances.asOfDate,
    dueDate: null,
    total: openingBalances.amount,
    party: (partyType) => ({ column: openingBalances.partyId, where: eq(openingBalances.partyType, partyType) }),
    // An advance is money already paid or received, never something to settle.
    where: ne(openingBalances.direction, "advance"),
  },
};

/** The rows of one party in a target table, or null when the table never holds that party type. */
function ofParty(target: SettlementTarget, partyType: PartyType, partyId: string): SQL | null {
  const party = target.party(partyType);
  return party ? and(party.where, eq(party.column, partyId))! : null;
}

export type SettlementSource = {
  docType: DocType;
  docId: string;
  /** The source document's whole amount; what earlier allocations used is deducted here. */
  amount: string;
};

export type SettlementAllocation = { docType: SettlementTargetType; docId: string; amount: string };

export type AllocateSettlementInput = {
  partyType: PartyType;
  partyId: string;
  source: SettlementSource;
  /** Amounts per target, or `"fifo"`: oldest due date (or date) first until the source is used up. */
  targets: readonly SettlementAllocation[] | "fifo";
  settledDate: string;
  entryVisibility: EntryVisibility;
};

export type SettlementResult = {
  allocations: SettlementAllocation[];
  /** What is left of the source (an advance). */
  unallocated: string;
};

type TargetRow = {
  id: string;
  number: string | null;
  date: string;
  dueDate: string | null;
  total: string;
  paidTotal: string;
  balanceDue: string;
  status: DocStatus;
};

type LockedTarget = TargetRow & { docType: SettlementTargetType };

/** The status of a target with this much paid and still due. */
export function paymentStatusFor(paidTotal: string | Decimal, balanceDue: string | Decimal): PaymentStatus {
  if (D(balanceDue).lte(0)) return "paid";
  return D(paidTotal).isZero() ? "unpaid" : "partial";
}

/**
 * Serializes allocations and voids of one source document until commit. Source documents live in other tables, so this
 * is an advisory lock rather than a row lock.
 */
export async function lockSettlementSource(tx: Tx, docType: DocType, docId: string): Promise<void> {
  const key = `rsl:settlement_source:${docType}:${docId.toLowerCase()}`;
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
}

const activeOfSource = (ctx: { orgId: string; storeId: string | null }, docType: DocType, docId: string) =>
  and(
    scopeStore(settlements, ctx),
    eq(settlements.sourceDocType, docType),
    eq(settlements.sourceDocId, docId),
    isNull(settlements.voidedAt),
  );

/** The amount of a source document already allocated to targets (active settlements). */
export async function getSourceAllocated(
  ctx: { db: Db | Tx; orgId: string; storeId: string | null },
  docType: DocType,
  docId: string,
): Promise<Decimal> {
  const rows = await ctx.db
    .select({ amount: settlements.amount })
    .from(settlements)
    .where(activeOfSource(ctx, docType, docId));
  return sum(rows.map((r) => r.amount));
}

/** True while a document has active settlements, as a target or as a source; it cannot be cancelled then. */
export async function hasActiveSettlements(
  tx: Tx,
  ctx: { orgId: string; storeId: string | null },
  docType: DocType,
  docId: string,
): Promise<boolean> {
  const targetType = SETTLEMENT_TARGET_TYPES.find((t) => t === docType);
  const [row] = await tx
    .select({ id: settlements.id })
    .from(settlements)
    .where(
      and(
        scopeStore(settlements, ctx),
        isNull(settlements.voidedAt),
        or(
          and(eq(settlements.sourceDocType, docType), eq(settlements.sourceDocId, docId)),
          targetType ? and(eq(settlements.targetDocType, targetType), eq(settlements.targetDocId, docId)) : undefined,
        ),
      ),
    )
    .limit(1);
  return row !== undefined;
}

function requireTarget(docType: SettlementTargetType): SettlementTarget {
  const target = SETTLEMENT_TARGETS[docType];
  if (!target) throw new AppError("INTERNAL", `No settlement target is registered for ${docType}`);
  return target;
}

/** The rows of one target table, optionally row-locked in id order. */
async function selectTargets(
  db: Db | Tx,
  def: SettlementTarget,
  where: SQL | undefined,
  lock: boolean,
): Promise<TargetRow[]> {
  const { table } = def;
  const query = db
    .select({
      id: table.id,
      number: table.docNumber,
      date: def.date,
      dueDate: def.dueDate ?? sql<string | null>`null`,
      total: def.total,
      paidTotal: table.paidTotal,
      balanceDue: table.balanceDue,
      status: table.status,
    })
    .from(table as PgTable)
    .where(where)
    .orderBy(asc(table.id));
  return (await (lock ? query.for("update") : query)) as TargetRow[];
}

/** Open (posted, still due) documents of a party in the registered tables, or null for tables that do not apply. */
function openWhere(
  def: SettlementTarget,
  ctx: { orgId: string; storeId: string | null },
  partyType: PartyType,
  partyId: string,
  visibility: SQL | undefined,
): SQL | null {
  const party = ofParty(def, partyType, partyId);
  if (!party) return null;
  return and(
    scopeStore(def.table, ctx),
    visibility,
    party,
    def.where,
    eq(def.table.status, "posted"),
    gt(def.table.balanceDue, "0"),
  )!;
}

/** Oldest due date first (the document date when there is none), then date, then number. */
function compareFifo(a: LockedTarget, b: LockedTarget): number {
  const keys = (t: LockedTarget) => [t.dueDate ?? t.date, t.date, t.number ?? "", t.id];
  const left = keys(a);
  const right = keys(b);
  const at = left.findIndex((value, i) => value !== right[i]);
  return at === -1 ? 0 : left[at]! < right[at]! ? -1 : 1;
}

/**
 * The party's open documents in this store and entry view, in FIFO order (for allocation screens). Pass the
 * request context; the consolidated view lists both classes.
 */
export async function listOpenTargets(
  ctx: { db: Db | Tx; orgId: string; storeId: string | null; entryView: EntryView },
  partyType: PartyType,
  partyId: string,
): Promise<OpenTarget[]> {
  const found: LockedTarget[] = [];
  for (const docType of SETTLEMENT_TARGET_TYPES) {
    const def = SETTLEMENT_TARGETS[docType];
    if (!def) continue;
    const where = openWhere(def, ctx, partyType, partyId, scopeEntryVisibility(def.table, ctx));
    if (!where) continue;
    const rows = await selectTargets(ctx.db, def, where, false);
    found.push(...rows.map((row) => ({ ...row, docType })));
  }
  return found.sort(compareFifo).map(({ docType, id, number, date, dueDate, total, balanceDue }) => ({
    docType,
    docId: id,
    number,
    date,
    dueDate,
    total,
    balanceDue,
  }));
}

function parseAmount(value: string): Decimal {
  const amount = D(value);
  if (!amount.gt(0) || !amount.eq(roundMoney(amount))) {
    throw new AppError("VALIDATION", "Enter an amount of more than 0 with at most 2 decimals.");
  }
  return amount;
}

/** Writes the paid amounts of a locked target after `delta` more (or less) is settled. */
async function applyToTarget(tx: Tx, ctx: SettlementContext, target: LockedTarget, delta: Decimal) {
  const { table } = requireTarget(target.docType);
  const paidTotal = D(target.paidTotal).plus(delta);
  const balanceDue = D(target.balanceDue).minus(delta);
  await tx
    .update(table as PgTable)
    .set({
      paidTotal: paidTotal.toFixed(2),
      balanceDue: balanceDue.toFixed(2),
      paymentStatus: paymentStatusFor(paidTotal, balanceDue),
      updatedBy: ctx.userId,
    } as Record<string, unknown>)
    .where(and(scopeStore(table, ctx), eq(table.id, target.id)));
}

/**
 * Locks the listed targets, which must be open documents of the party, store and visibility class of the source.
 * Another class or party is reported as not found, without revealing anything about it.
 */
async function lockListedTargets(
  tx: Tx,
  ctx: SettlementContext,
  input: AllocateSettlementInput,
  listed: readonly { docType: SettlementTargetType; docId: string }[],
): Promise<LockedTarget[]> {
  const byType = new Map<SettlementTargetType, string[]>();
  for (const { docType, docId } of listed) byType.set(docType, [...(byType.get(docType) ?? []), docId]);

  const locked: LockedTarget[] = [];
  for (const docType of SETTLEMENT_TARGET_TYPES) {
    const ids = byType.get(docType);
    if (!ids) continue;
    const def = requireTarget(docType);
    const party = ofParty(def, input.partyType, input.partyId);
    const rows = party
      ? await selectTargets(
          tx,
          def,
          and(
            scopeStore(def.table, ctx),
            eq(def.table.entryVisibility, input.entryVisibility),
            party,
            def.where,
            inArray(def.table.id, ids),
          ),
          true,
        )
      : [];
    if (rows.length !== ids.length) throw new AppError("NOT_FOUND", "The document to settle was not found.");
    if (rows.some((row) => row.status !== "posted")) {
      throw new AppError("INVALID_STATE", "Only posted documents can be settled.");
    }
    locked.push(...rows.map((row) => ({ ...row, docType })));
  }
  return locked;
}

/**
 * Allocates (part of) a source document to the party's open documents and updates their paid amounts. Call it inside
 * the source document's transaction, after its date checks (`assertDateOpen`). Amounts above the balance due or above
 * what is left of the source are rejected (`VALIDATION`).
 */
export async function allocateSettlement(
  tx: Tx,
  ctx: SettlementContext,
  input: AllocateSettlementInput,
): Promise<SettlementResult> {
  if (!ctx.storeId) throw new AppError("INTERNAL", "Settlements need a store context");
  const partyId = input.partyId.toLowerCase();
  const docId = input.source.docId.toLowerCase();
  const sourceAmount = parseAmount(input.source.amount);

  const listed =
    input.targets === "fifo"
      ? null
      : input.targets.map((t) => ({ docType: t.docType, docId: t.docId.toLowerCase(), amount: parseAmount(t.amount) }));
  if (listed && new Set(listed.map((t) => `${t.docType}:${t.docId}`)).size !== listed.length) {
    throw new AppError("VALIDATION", "A document is listed twice.");
  }

  await lockSettlementSource(tx, input.source.docType, docId);
  const allocated = await getSourceAllocated({ ...ctx, db: tx }, input.source.docType, docId);
  const available = sourceAmount.minus(allocated);

  let plan: { target: LockedTarget; amount: Decimal }[];
  if (listed) {
    if (sum(listed.map((t) => t.amount)).gt(available)) {
      throw new AppError("VALIDATION", "The allocation is more than the unallocated amount.");
    }
    const targets = await lockListedTargets(tx, ctx, { ...input, partyId }, listed);
    plan = listed.map((item) => {
      const target = targets.find((t) => t.docType === item.docType && t.id === item.docId)!;
      if (item.amount.gt(target.balanceDue)) {
        throw new AppError("VALIDATION", "The allocation is more than the balance due.");
      }
      return { target, amount: item.amount };
    });
  } else {
    const open: LockedTarget[] = [];
    for (const docType of SETTLEMENT_TARGET_TYPES) {
      const def = SETTLEMENT_TARGETS[docType];
      if (!def || available.lte(0)) continue;
      const where = openWhere(def, ctx, input.partyType, partyId, eq(def.table.entryVisibility, input.entryVisibility));
      if (!where) continue;
      const rows = await selectTargets(tx, def, where, true);
      open.push(...rows.map((row) => ({ ...row, docType })));
    }
    plan = [];
    let remaining = available;
    for (const target of open.sort(compareFifo)) {
      if (remaining.lte(0)) break;
      const amount = D(target.balanceDue).lt(remaining) ? D(target.balanceDue) : remaining;
      plan.push({ target, amount });
      remaining = remaining.minus(amount);
    }
  }

  for (const { target, amount } of plan) await applyToTarget(tx, ctx, target, amount);
  if (plan.length > 0) {
    await tx.insert(settlements).values(
      plan.map(({ target, amount }) => ({
        orgId: ctx.orgId,
        storeId: ctx.storeId!,
        partyType: input.partyType,
        partyId,
        sourceDocType: input.source.docType,
        sourceDocId: docId,
        targetDocType: target.docType,
        targetDocId: target.id,
        amount: amount.toFixed(2),
        settledDate: input.settledDate,
        entryVisibility: input.entryVisibility,
        createdBy: ctx.userId,
      })),
    );
  }
  return {
    allocations: plan.map(({ target, amount }) => ({
      docType: target.docType,
      docId: target.id,
      amount: amount.toFixed(2),
    })),
    unallocated: available.minus(sum(plan.map((p) => p.amount))).toFixed(2),
  };
}

/**
 * Voids every active settlement of a source document (on its cancellation) and restores the targets' paid amounts.
 * Returns what was voided. Call it inside the source document's transaction.
 */
export async function voidSettlementsForSource(
  tx: Tx,
  ctx: SettlementContext,
  docType: DocType,
  docId: string,
): Promise<SettlementAllocation[]> {
  if (!ctx.storeId) throw new AppError("INTERNAL", "Settlements need a store context");
  await lockSettlementSource(tx, docType, docId);
  const active = await tx
    .select()
    .from(settlements)
    .where(activeOfSource(ctx, docType, docId.toLowerCase()))
    .orderBy(asc(settlements.id));
  if (active.length === 0) return [];

  for (const targetType of SETTLEMENT_TARGET_TYPES) {
    const ofType = active.filter((s) => s.targetDocType === targetType);
    if (ofType.length === 0) continue;
    const def = requireTarget(targetType);
    const ids = [...new Set(ofType.map((s) => s.targetDocId))];
    const rows = await selectTargets(tx, def, and(scopeStore(def.table, ctx), inArray(def.table.id, ids)), true);
    for (const row of rows) {
      const total = sum(ofType.filter((s) => s.targetDocId === row.id).map((s) => s.amount));
      await applyToTarget(tx, ctx, { ...row, docType: targetType }, total.negated());
    }
  }
  await tx
    .update(settlements)
    .set({ voidedAt: new Date(), voidedBy: ctx.userId })
    .where(
      and(
        scopeStore(settlements, ctx),
        inArray(
          settlements.id,
          active.map((s) => s.id),
        ),
      ),
    );
  return active.map((s) => ({ docType: s.targetDocType, docId: s.targetDocId, amount: s.amount }));
}
