// Stock and party ledger invariants of one store (spec 02 §9), checked independently of the ledger code.
import { asc, eq } from "drizzle-orm";
import { expect } from "vitest";
import { getDb } from "@/core/db";
import {
  customers,
  openingBalances,
  partyLedgerEntries,
  settlements,
  stockAdjustments,
  stockBalances,
  stockCounts,
  stockMovements,
  stores,
  suppliers,
} from "@/core/db/schema";
import { D, roundMoney, sum } from "@/core/money";

/** A document that can be settled, as the party checks need it. */
export type SettledDocument = {
  id: string;
  partyType: string;
  partyId: string;
  entryVisibility: string;
  status: string;
  total: string;
  paidTotal: string;
  balanceDue: string;
  paymentStatus: string;
  /** An advance opening balance: never due, never settled. */
  advance?: boolean;
};

export type PartyInvariantOptions = {
  /** Settled documents per target type beyond opening balances (P05 adds bills, P06 sales). */
  targets?: Record<string, SettledDocument[]>;
};

/**
 * Fails the test when a balance, running quantity, value, cancelled document, party ledger entry or settled amount of
 * the store is inconsistent.
 */
export async function assertLedgerInvariants(storeId: string, options: PartyInvariantOptions = {}): Promise<void> {
  const db = getDb();
  const movements = await db
    .select()
    .from(stockMovements)
    .where(eq(stockMovements.storeId, storeId))
    .orderBy(asc(stockMovements.seq));
  const balances = await db.select().from(stockBalances).where(eq(stockBalances.storeId, storeId));
  const problems: string[] = [];

  const running = new Map<string, { qty: ReturnType<typeof D>; avgCost: string }>();
  for (const m of movements) {
    const moved = D(m.qtyIn).plus(m.qtyOut);
    const qty = (running.get(m.itemId)?.qty ?? D(0)).plus(m.qtyIn).minus(m.qtyOut);
    running.set(m.itemId, { qty, avgCost: m.avgCostAfter });
    if (!qty.eq(m.balanceQtyAfter)) {
      problems.push(`movement ${m.seq}: balance_qty_after ${m.balanceQtyAfter}, expected ${qty.toFixed()}`);
    }
    if (!roundMoney(moved.times(m.unitCost)).eq(m.value)) {
      problems.push(`movement ${m.seq}: value ${m.value} is not ${moved.toFixed()} × ${m.unitCost}`);
    }
  }

  const balanceOf = new Map(balances.map((b) => [b.itemId, b]));
  for (const itemId of new Set([...running.keys(), ...balanceOf.keys()])) {
    const balance = balanceOf.get(itemId);
    const last = running.get(itemId);
    if (!balance) {
      problems.push(`item ${itemId}: movements without a balance row`);
      continue;
    }
    if (!D(balance.qtyOnHand).eq(last?.qty ?? D(0))) {
      problems.push(`item ${itemId}: on hand ${balance.qtyOnHand}, movements give ${last?.qty.toFixed() ?? 0}`);
    }
    if (!D(balance.avgCost).eq(last?.avgCost ?? "0")) {
      problems.push(`item ${itemId}: average ${balance.avgCost}, last movement has ${last?.avgCost ?? 0}`);
    }
    if (!roundMoney(D(balance.qtyOnHand).times(balance.avgCost)).eq(balance.stockValue)) {
      problems.push(`item ${itemId}: stock value ${balance.stockValue} is not quantity × average`);
    }
  }

  // A cancelled or reversed document nets to zero in quantity and value for every item.
  const cancelled = [
    ...(await db
      .select({ id: stockAdjustments.id, status: stockAdjustments.status })
      .from(stockAdjustments)
      .where(eq(stockAdjustments.storeId, storeId))),
    ...(await db
      .select({ id: stockCounts.id, status: stockCounts.status })
      .from(stockCounts)
      .where(eq(stockCounts.storeId, storeId))),
  ]
    .filter((doc) => doc.status === "cancelled")
    .map((doc) => doc.id);
  const reversedDocs = new Set([...cancelled, ...movements.filter((m) => m.reversesMovementId).map((m) => m.docId)]);
  for (const docId of reversedDocs) {
    const ofDoc = movements.filter((m) => m.docId === docId);
    for (const itemId of new Set(ofDoc.map((m) => m.itemId))) {
      const lines = ofDoc.filter((m) => m.itemId === itemId);
      const qty = sum(lines.map((m) => D(m.qtyIn).minus(m.qtyOut)));
      const value = sum(lines.map((m) => (D(m.qtyIn).gt(0) ? D(m.value) : D(m.value).negated())));
      if (!qty.isZero() || !value.isZero()) {
        problems.push(
          `document ${docId}, item ${itemId}: does not net to zero (${qty.toFixed()} / ${value.toFixed()})`,
        );
      }
    }
  }

  expect(problems, "stock ledger invariants").toEqual([]);
  expect(await partyProblems(storeId, options), "party ledger invariants").toEqual([]);
}

async function partyProblems(storeId: string, options: PartyInvariantOptions): Promise<string[]> {
  const db = getDb();
  const problems: string[] = [];
  const entries = await db
    .select()
    .from(partyLedgerEntries)
    .where(eq(partyLedgerEntries.storeId, storeId))
    .orderBy(asc(partyLedgerEntries.seq));
  const balances = await db.select().from(openingBalances).where(eq(openingBalances.storeId, storeId));
  const allocations = await db.select().from(settlements).where(eq(settlements.storeId, storeId));

  // Every entry is for a named party of the store's organization.
  const [store] = await db.select({ orgId: stores.orgId }).from(stores).where(eq(stores.id, storeId));
  const parties = new Set<string>();
  if (store) {
    const named = await db.select().from(customers).where(eq(customers.orgId, store.orgId));
    const vendors = await db.select().from(suppliers).where(eq(suppliers.orgId, store.orgId));
    for (const c of named) if (!c.isWalkIn) parties.add(`customer:${c.id}`);
    for (const s of vendors) parties.add(`supplier:${s.id}`);
  }
  for (const e of entries) {
    if (!parties.has(`${e.partyType}:${e.partyId}`)) problems.push(`entry ${e.seq}: unknown or walk-in party`);
  }

  // A reversal mirrors its original; a reversed or cancelled document nets to zero for every party.
  const byId = new Map(entries.map((e) => [e.id, e]));
  for (const e of entries.filter((entry) => entry.reversesEntryId)) {
    const original = byId.get(e.reversesEntryId!);
    if (
      !original ||
      original.reversesEntryId !== null ||
      original.partyId !== e.partyId ||
      original.partyType !== e.partyType ||
      original.docId !== e.docId ||
      original.entryVisibility !== e.entryVisibility ||
      !D(original.debit).eq(e.credit) ||
      !D(original.credit).eq(e.debit)
    ) {
      problems.push(`entry ${e.seq}: is not the mirror of its original`);
    }
  }
  const net = (rows: typeof entries) => sum(rows.map((e) => D(e.debit).minus(e.credit)));
  const reversedDocs = new Set([
    ...balances.filter((b) => b.status === "cancelled").map((b) => b.id),
    ...entries.filter((e) => e.reversesEntryId).map((e) => e.docId),
  ]);
  for (const docId of reversedDocs) {
    const ofDoc = entries.filter((e) => e.docId === docId);
    for (const partyId of new Set(ofDoc.map((e) => e.partyId))) {
      const total = net(ofDoc.filter((e) => e.partyId === partyId));
      if (!total.isZero()) problems.push(`document ${docId}: ledger does not net to zero (${total.toFixed()})`);
    }
  }

  // A posted opening balance is exactly its ledger entries.
  for (const b of balances.filter((row) => row.status === "posted")) {
    const credit = (b.partyType === "supplier") === (b.direction !== "advance");
    const expected = credit ? D(b.amount).negated() : D(b.amount);
    const ofDoc = entries.filter((e) => e.docType === "opening_balance" && e.docId === b.id);
    const matches = ofDoc.every(
      (e) => e.partyId === b.partyId && e.partyType === b.partyType && e.entryVisibility === b.entryVisibility,
    );
    if (!net(ofDoc).eq(expected) || !matches) {
      problems.push(`opening balance ${b.docNumber}: entries ${net(ofDoc).toFixed()}, expected ${expected.toFixed()}`);
    }
  }

  // Paid amounts are the active settlements, of the same party and class.
  const targets = new Map<string, SettledDocument[]>(
    Object.entries({
      opening_balance: balances.map((b) => ({ ...b, total: b.amount, advance: b.direction === "advance" })),
      ...options.targets,
    }),
  );
  const active = allocations.filter((s) => s.voidedAt === null);
  for (const s of active) {
    const list = targets.get(s.targetDocType);
    if (!list) {
      problems.push(`settlement ${s.id}: no check for ${s.targetDocType} targets; add them to the helper`);
      continue;
    }
    const target = list.find((t) => t.id === s.targetDocId);
    if (
      !target ||
      target.advance ||
      target.status !== "posted" ||
      target.partyId !== s.partyId ||
      target.partyType !== s.partyType ||
      target.entryVisibility !== s.entryVisibility
    ) {
      problems.push(`settlement ${s.id}: target is missing, not posted, or of another party or class`);
    }
  }
  for (const [docType, list] of targets) {
    for (const t of list) {
      const paid = sum(
        active.filter((s) => s.targetDocType === docType && s.targetDocId === t.id).map((s) => s.amount),
      );
      const due = t.advance ? D(0) : D(t.total).minus(t.paidTotal);
      const status = due.isZero() ? "paid" : D(t.paidTotal).isZero() ? "unpaid" : "partial";
      if (!paid.eq(t.paidTotal) || due.lt(0) || !due.eq(t.balanceDue) || status !== t.paymentStatus) {
        problems.push(
          `${docType} ${t.id}: paid ${t.paidTotal}, due ${t.balanceDue}, ${t.paymentStatus}; ` +
            `settlements give ${paid.toFixed()}`,
        );
      }
    }
  }
  return problems;
}
