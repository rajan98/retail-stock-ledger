// The only writer of rsl_party_ledger_entries (spec modules/parties-and-ledger §2.3, spec 02 §5).
import "server-only";
import { and, desc, eq, inArray } from "drizzle-orm";
import type { EntryVisibility, Tx } from "@/core/db";
import { scopeOrg, scopeStore } from "@/core/db/scope";
import type { DocType } from "@/core/documents/types";
import { AppError } from "@/core/errors";
import { D, roundMoney } from "@/core/money";
import { stores } from "@/core/tenancy/schema";
import { customers, partyLedgerEntries, suppliers } from "./schema";
import type { PartyRef } from "./types";

/** The tenant and store whose ledger is written (a `RequestContext` of a store page fits). */
export type PartyLedgerContext = { orgId: string; storeId: string | null; userId: string | null };

export type PartyLedgerEntry = typeof partyLedgerEntries.$inferSelect;

/** One money effect: exactly one of `debit` and `credit` is more than 0 (sign convention in spec 02 §5). */
export type PartyLedgerEntryInput = PartyRef & {
  debit?: string | null;
  credit?: string | null;
  narration?: string | null;
};

export type PartyLedgerOptions = {
  docType: DocType;
  docId: string;
  /** Business date of the document. */
  entryDate: string;
  entryVisibility: EntryVisibility;
};

/** Key of a party in the map returned by `requireLedgerParties`. */
export const partyKey = ({ partyType, partyId }: PartyRef) => `${partyType}:${partyId.toLowerCase()}`;

/**
 * Names of parties that may have ledger entries, keyed by `partyKey`: parties of the organization, never the walk-in
 * customer (`NOT_FOUND` / `VALIDATION`).
 */
export async function requireLedgerParties(
  tx: Tx,
  ctx: { orgId: string },
  refs: readonly PartyRef[],
): Promise<Map<string, string>> {
  const idsOf = (partyType: PartyRef["partyType"]) => [
    ...new Set(refs.filter((r) => r.partyType === partyType).map((r) => r.partyId.toLowerCase())),
  ];
  const names = new Map<string, string>();

  const supplierIds = idsOf("supplier");
  if (supplierIds.length > 0) {
    const found = await tx
      .select({ id: suppliers.id, name: suppliers.name })
      .from(suppliers)
      .where(and(scopeOrg(suppliers, ctx), inArray(suppliers.id, supplierIds)));
    if (found.length !== supplierIds.length) throw new AppError("NOT_FOUND", "Supplier not found.");
    for (const row of found) names.set(partyKey({ partyType: "supplier", partyId: row.id }), row.name);
  }

  const customerIds = idsOf("customer");
  if (customerIds.length > 0) {
    const found = await tx
      .select({ id: customers.id, name: customers.name, isWalkIn: customers.isWalkIn })
      .from(customers)
      .where(and(scopeOrg(customers, ctx), inArray(customers.id, customerIds)));
    if (found.length !== customerIds.length) throw new AppError("NOT_FOUND", "Customer not found.");
    if (found.some((row) => row.isWalkIn)) {
      throw new AppError("VALIDATION", "The walk-in customer has no account. Walk-in sales are paid in full.");
    }
    for (const row of found) names.set(partyKey({ partyType: "customer", partyId: row.id }), row.name);
  }
  return names;
}

/** The store of the context, which must be a store of the organization. */
async function requireStore(tx: Tx, ctx: PartyLedgerContext): Promise<string> {
  if (!ctx.storeId) throw new AppError("INTERNAL", "Party ledger entries need a store context");
  const [store] = await tx
    .select({ id: stores.id })
    .from(stores)
    .where(and(scopeOrg(stores, ctx), eq(stores.id, ctx.storeId)));
  if (!store) throw new AppError("NOT_FOUND", "Store not found.");
  return ctx.storeId;
}

/**
 * Writes the party ledger entries of one document. The only way to change a party balance; call it inside the
 * document's transaction.
 */
export async function postPartyLedger(
  tx: Tx,
  ctx: PartyLedgerContext,
  entries: readonly PartyLedgerEntryInput[],
  options: PartyLedgerOptions,
): Promise<PartyLedgerEntry[]> {
  const storeId = await requireStore(tx, ctx);
  if (entries.length === 0) return [];
  const rows = entries.map((entry) => {
    const debit = roundMoney(entry.debit ?? "0");
    const credit = roundMoney(entry.credit ?? "0");
    if (debit.lt(0) || credit.lt(0) || debit.gt(0) === credit.gt(0)) {
      throw new AppError("VALIDATION", "A ledger entry needs either a debit or a credit of more than 0.");
    }
    return {
      orgId: ctx.orgId,
      storeId,
      partyType: entry.partyType,
      partyId: entry.partyId.toLowerCase(),
      entryDate: options.entryDate,
      docType: options.docType,
      docId: options.docId,
      debit: debit.toFixed(2),
      credit: credit.toFixed(2),
      narration: entry.narration ?? null,
      entryVisibility: options.entryVisibility,
      createdBy: ctx.userId,
    };
  });
  await requireLedgerParties(tx, ctx, rows);
  const written = await tx.insert(partyLedgerEntries).values(rows).returning();
  return written.sort((a, b) => a.seq - b.seq);
}

/**
 * Cancels the ledger effect of a document: mirrors every entry not yet reversed, on the original date and with the
 * original visibility. Returns nothing when there is nothing left to reverse. The caller holds the document's row lock;
 * a unique index on `reverses_entry_id` stops any double reversal.
 */
export async function reversePartyLedgerForDocument(
  tx: Tx,
  ctx: PartyLedgerContext,
  docType: DocType,
  docId: string,
): Promise<PartyLedgerEntry[]> {
  const storeId = await requireStore(tx, ctx);
  const entries = await tx
    .select()
    .from(partyLedgerEntries)
    .where(
      and(
        scopeStore(partyLedgerEntries, { orgId: ctx.orgId, storeId }),
        eq(partyLedgerEntries.docType, docType),
        eq(partyLedgerEntries.docId, docId),
      ),
    )
    .orderBy(desc(partyLedgerEntries.seq));
  const reversed = new Set(entries.map((e) => e.reversesEntryId));
  const originals = entries.filter((e) => e.reversesEntryId === null && !reversed.has(e.id)).reverse();
  if (originals.length === 0) return [];
  const written = await tx
    .insert(partyLedgerEntries)
    .values(
      originals.map((original) => ({
        orgId: ctx.orgId,
        storeId,
        partyType: original.partyType,
        partyId: original.partyId,
        entryDate: original.entryDate,
        docType: original.docType,
        docId: original.docId,
        debit: D(original.credit).toFixed(2),
        credit: D(original.debit).toFixed(2),
        narration: original.narration ? `Reversal: ${original.narration}` : "Reversal",
        reversesEntryId: original.id,
        entryVisibility: original.entryVisibility,
        createdBy: ctx.userId,
      })),
    )
    .returning();
  return written.sort((a, b) => a.seq - b.seq);
}
