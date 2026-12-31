// Aging and overdue amounts of open (posted, still due) documents, per spec 02 §5: age counts from the due date, or
// the document date when there is none. Uses the settlement target registry, so bills and sales join by registering.
import "server-only";
import { differenceInCalendarDays, parseISO } from "date-fns";
import { and, eq, gt, lte, or, sql, type SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { todayInStore } from "@/core/dates";
import { scopeEntryVisibility, scopeStore } from "@/core/db/scope";
import { D, sum, type Decimal } from "@/core/money";
import { partyLedgerEntries } from "../schema";
import { SETTLEMENT_TARGETS } from "../settlements";
import { AGING_BUCKETS, SETTLEMENT_TARGET_TYPES, type AgingBucket, type PartyType } from "../types";
import { getPartyBalances, partyEntriesWhere, type PartyReadScope } from "./balances";
import { isId } from "./filters";

export type AgingScope = PartyReadScope & { storeTimezone: string };

export type AgingAmounts = {
  buckets: Record<AgingBucket, string>;
  /** All open amounts (the sum of the buckets). */
  total: string;
  /** Open amounts whose due date (or date) is before `asOf`. */
  overdue: string;
};

export type PartyAgingRow = AgingAmounts & { partyId: string };

export type PartyAging = {
  asOf: string;
  /** Parties with open documents only. */
  rows: PartyAgingRow[];
  totals: AgingAmounts;
};

export type AgingParams = {
  /** Defaults to today in the store. Documents dated later are left out. */
  asOf?: string;
  /** Only these parties; all parties of the type without it. */
  partyIds?: readonly string[];
};

type OpenAmount = { partyId: string; date: string; dueDate: string | null; balanceDue: string };

/** The bucket of an amount this many days past its due date (not yet due is 0 or less). */
export function agingBucketOf(days: number): AgingBucket {
  if (days <= 30) return "0-30";
  if (days <= 60) return "31-60";
  return days <= 90 ? "61-90" : "90+";
}

/** Parties of the type with ledger entries in this store and view. */
async function partiesWithEntries(ctx: PartyReadScope, partyType: PartyType): Promise<string[]> {
  const rows = await ctx.db
    .selectDistinct({ partyId: partyLedgerEntries.partyId })
    .from(partyLedgerEntries)
    .where(partyEntriesWhere(ctx, partyType));
  return rows.map((row) => row.partyId);
}

async function openAmounts(
  ctx: PartyReadScope,
  partyType: PartyType,
  partyIds: readonly string[],
  asOf: string,
): Promise<OpenAmount[]> {
  const found: OpenAmount[] = [];
  for (const docType of SETTLEMENT_TARGET_TYPES) {
    const def = SETTLEMENT_TARGETS[docType];
    if (!def) continue;
    const parties = partyIds.flatMap((id) => {
      const where = def.ofParty(partyType, id);
      return where ? [{ id, where }] : [];
    });
    if (parties.length === 0) continue;
    // The registry only says which rows belong to one party, so each row is labelled by its matching condition.
    const cases: SQL[] = parties.map((p) => sql`when ${p.where} then ${p.id}`);
    const rows = await ctx.db
      .select({
        partyId: sql<string>`case ${sql.join(cases, sql` `)} end`,
        date: def.date,
        dueDate: def.dueDate ?? sql<string | null>`null`,
        balanceDue: def.table.balanceDue,
      })
      .from(def.table as PgTable)
      .where(
        and(
          scopeStore(def.table, ctx),
          scopeEntryVisibility(def.table, ctx),
          or(...parties.map((p) => p.where)),
          def.where,
          eq(def.table.status, "posted"),
          gt(def.table.balanceDue, "0"),
          lte(def.date, asOf),
        ),
      );
    found.push(...(rows as OpenAmount[]));
  }
  return found;
}

function amountsOf(rows: readonly OpenAmount[], asOf: string): AgingAmounts {
  const buckets = new Map<AgingBucket, Decimal>(AGING_BUCKETS.map((bucket) => [bucket, D(0)]));
  let overdue = D(0);
  for (const row of rows) {
    const days = differenceInCalendarDays(parseISO(asOf), parseISO(row.dueDate ?? row.date));
    const bucket = agingBucketOf(days);
    buckets.set(bucket, buckets.get(bucket)!.plus(row.balanceDue));
    if (days > 0) overdue = overdue.plus(row.balanceDue);
  }
  return {
    buckets: Object.fromEntries([...buckets].map(([bucket, value]) => [bucket, value.toFixed(2)])) as Record<
      AgingBucket,
      string
    >,
    total: sum(rows.map((row) => row.balanceDue)).toFixed(2),
    overdue: overdue.toFixed(2),
  };
}

/**
 * Open amounts of suppliers or customers by age, in the current store and entry view. Uses today's balances due, so an
 * earlier `asOf` does not undo later payments. Unallocated advances are not deducted. Callers authorize (`party.read`).
 */
export async function getAging(ctx: AgingScope, partyType: PartyType, params: AgingParams = {}): Promise<PartyAging> {
  const asOf = params.asOf ?? todayInStore(ctx);
  const ids = params.partyIds
    ? [...new Set(params.partyIds.filter(isId).map((id) => id.toLowerCase()))]
    : await partiesWithEntries(ctx, partyType);
  const open = ids.length === 0 ? [] : await openAmounts(ctx, partyType, ids, asOf);

  const byParty = new Map<string, OpenAmount[]>();
  for (const row of open) {
    const rows = byParty.get(row.partyId);
    if (rows) rows.push(row);
    else byParty.set(row.partyId, [row]);
  }
  return {
    asOf,
    rows: [...byParty].map(([partyId, rows]) => ({ partyId, ...amountsOf(rows, asOf) })),
    totals: amountsOf(open, asOf),
  };
}

/** The balance and overdue columns of the supplier and customer lists. */
export async function getPartyFigures(
  ctx: AgingScope,
  partyType: PartyType,
  partyIds: string[],
): Promise<{ balances: Record<string, string>; overdue: Record<string, string> }> {
  const [balances, aging] = await Promise.all([
    getPartyBalances(ctx, partyType, partyIds),
    getAging(ctx, partyType, { partyIds }),
  ]);
  return { balances, overdue: Object.fromEntries(aging.rows.map((row) => [row.partyId, row.overdue])) };
}
