// Party balances of the current store and entry view, read from the party ledger. Callers authorize (`party.read`).
import "server-only";
import { and, eq, inArray, sql, type SQL } from "drizzle-orm";
import type { EntryView } from "@/core/auth/types";
import type { Db, Tx } from "@/core/db";
import { scopeEntryVisibility, scopeStore } from "@/core/db/scope";
import { D } from "@/core/money";
import { partyLedgerEntries } from "../schema";
import type { PartyType } from "../types";
import { isId } from "@/core/ids";

/** A request context of a store page fits. */
export type PartyReadScope = {
  db: Db | Tx;
  orgId: string;
  storeId: string | null;
  entryView: EntryView;
};

/** The ledger rows of this store and view for one party type. */
export function partyEntriesWhere(ctx: PartyReadScope, partyType: PartyType): SQL {
  return and(
    scopeStore(partyLedgerEntries, ctx),
    scopeEntryVisibility(partyLedgerEntries, ctx),
    eq(partyLedgerEntries.partyType, partyType),
  )!;
}

/**
 * The sum of ledger rows as a balance: supplier payable = credit − debit, customer receivable = debit − credit
 * (spec 02 §5). A negative balance is an advance.
 */
export function balanceSum(partyType: PartyType): SQL<string> {
  const { debit, credit } = partyLedgerEntries;
  return partyType === "supplier"
    ? sql<string>`coalesce(sum(${credit} - ${debit}), 0)`
    : sql<string>`coalesce(sum(${debit} - ${credit}), 0)`;
}

/** Balances by party id; parties without ledger entries are left out (their balance is 0). */
export async function getPartyBalances(
  ctx: PartyReadScope,
  partyType: PartyType,
  partyIds: readonly string[],
): Promise<Record<string, string>> {
  const ids = [...new Set(partyIds.filter(isId).map((id) => id.toLowerCase()))];
  if (ids.length === 0) return {};
  const rows = await ctx.db
    .select({ partyId: partyLedgerEntries.partyId, balance: balanceSum(partyType) })
    .from(partyLedgerEntries)
    .where(and(partyEntriesWhere(ctx, partyType), inArray(partyLedgerEntries.partyId, ids)))
    .groupBy(partyLedgerEntries.partyId);
  return Object.fromEntries(rows.map((row) => [row.partyId, D(row.balance).toFixed(2)]));
}

/** What we owe a supplier, or a customer owes us, in the current store (negative is an advance). */
export async function getPartyBalance(ctx: PartyReadScope, partyType: PartyType, partyId: string): Promise<string> {
  const balances = await getPartyBalances(ctx, partyType, [partyId]);
  return balances[partyId.toLowerCase()] ?? "0.00";
}
