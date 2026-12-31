// The party statement of the current store and entry view: ledger entries with a running balance.
import "server-only";
import { and, asc, eq, gte, inArray, lt, lte } from "drizzle-orm";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";
import { z } from "zod";
import { scopeEntryVisibility, scopeStore } from "@/core/db/scope";
import type { DocType } from "@/core/documents/types";
import { D, sum } from "@/core/money";
import { openingBalances, partyLedgerEntries } from "../schema";
import type { PartyType } from "../types";
import { balanceSum, partyEntriesWhere, type PartyReadScope } from "./balances";
import { isId } from "@/core/ids";

/** A document table that gives statement lines their number. */
type NumberedDocuments = PgTable & {
  id: AnyPgColumn;
  orgId: AnyPgColumn;
  storeId: AnyPgColumn;
  docNumber: AnyPgColumn;
  entryVisibility: AnyPgColumn;
};

/** Add a document table here when its kind starts writing the party ledger (P05, P06). */
export const STATEMENT_DOCUMENTS: Partial<Record<DocType, NumberedDocuments>> = {
  opening_balance: openingBalances,
};

export type StatementParams = {
  /** First business date shown; earlier entries form the opening balance. Invalid or empty is open. */
  from?: string | null;
  /** Last business date shown. */
  to?: string | null;
};

export type StatementEntry = {
  id: string;
  date: string;
  docType: DocType;
  docId: string;
  docNumber: string | null;
  narration: string | null;
  debit: string;
  credit: string;
  /** Balance after this entry, in the sign convention of `getPartyBalance`. */
  balance: string;
  isReversal: boolean;
};

export type PartyStatement = {
  from: string | null;
  to: string | null;
  openingBalance: string;
  entries: StatementEntry[];
  totalDebit: string;
  totalCredit: string;
  closingBalance: string;
};

const dateOrNull = (value: string | null | undefined) => (z.iso.date().safeParse(value).success ? value! : null);

/** Document numbers by document id, for the registered kinds. */
async function documentNumbers(
  ctx: PartyReadScope,
  rows: readonly { docType: DocType; docId: string }[],
): Promise<Map<string, string>> {
  const numbers = new Map<string, string>();
  for (const [docType, table] of Object.entries(STATEMENT_DOCUMENTS) as [DocType, NumberedDocuments][]) {
    const ids = [...new Set(rows.filter((row) => row.docType === docType).map((row) => row.docId))];
    if (ids.length === 0) continue;
    const found = await ctx.db
      .select({ id: table.id, number: table.docNumber })
      .from(table as PgTable)
      .where(and(scopeStore(table, ctx), scopeEntryVisibility(table, ctx), inArray(table.id, ids)));
    for (const row of found) {
      if (row.number) numbers.set(row.id as string, row.number as string);
    }
  }
  return numbers;
}

/**
 * The party's ledger of the current store: the balance before `from`, then every entry up to `to` in date and posting
 * order with a running balance. Callers authorize (`party.read`).
 */
export async function getPartyStatement(
  ctx: PartyReadScope,
  partyType: PartyType,
  partyId: string,
  params: StatementParams = {},
): Promise<PartyStatement> {
  const from = dateOrNull(params.from);
  const to = dateOrNull(params.to);
  const { entryDate } = partyLedgerEntries;
  const ofParty = isId(partyId)
    ? and(partyEntriesWhere(ctx, partyType), eq(partyLedgerEntries.partyId, partyId.toLowerCase()))
    : null;

  const [before, rows] = ofParty
    ? await Promise.all([
        from
          ? ctx.db
              .select({ balance: balanceSum(partyType) })
              .from(partyLedgerEntries)
              .where(and(ofParty, lt(entryDate, from)))
          : [],
        ctx.db
          .select()
          .from(partyLedgerEntries)
          .where(and(ofParty, from ? gte(entryDate, from) : undefined, to ? lte(entryDate, to) : undefined))
          .orderBy(asc(entryDate), asc(partyLedgerEntries.seq)),
      ])
    : [[], []];

  const numbers = await documentNumbers(ctx, rows);
  const opening = D(before[0]?.balance ?? "0");
  let balance = opening;
  const entries = rows.map((row): StatementEntry => {
    const change = D(row.debit).minus(row.credit);
    balance = partyType === "supplier" ? balance.minus(change) : balance.plus(change);
    return {
      id: row.id,
      date: row.entryDate,
      docType: row.docType,
      docId: row.docId,
      docNumber: numbers.get(row.docId) ?? null,
      narration: row.narration,
      debit: row.debit,
      credit: row.credit,
      balance: balance.toFixed(2),
      isReversal: row.reversesEntryId !== null,
    };
  });

  return {
    from,
    to,
    openingBalance: opening.toFixed(2),
    entries,
    totalDebit: sum(rows.map((row) => row.debit)).toFixed(2),
    totalCredit: sum(rows.map((row) => row.credit)).toFixed(2),
    closingBalance: balance.toFixed(2),
  };
}
