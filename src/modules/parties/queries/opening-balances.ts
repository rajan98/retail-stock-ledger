// Reads of party opening balances of the current store and entry view.
import "server-only";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import type { EntryView } from "@/core/auth/types";
import type { Db, DocStatus, EntryVisibility, Tx } from "@/core/db";
import { scopeEntryVisibility, scopeOrg, scopeStore } from "@/core/db/scope";
import { customers, openingBalances, suppliers } from "../schema";
import type { OpeningDirection, PartyType, PaymentStatus } from "../types";

export type OpeningBalanceScope = {
  db: Db | Tx;
  orgId: string;
  storeId: string | null;
  entryView: EntryView;
};

export type OpeningBalanceListParams = {
  partyType?: PartyType;
  /** Cancelled ones are left out unless true. */
  includeCancelled?: boolean;
};

export type OpeningBalanceRow = {
  id: string;
  docNumber: string | null;
  partyType: PartyType;
  partyId: string;
  partyName: string;
  asOfDate: string;
  direction: OpeningDirection;
  amount: string;
  paidTotal: string;
  balanceDue: string;
  paymentStatus: PaymentStatus;
  status: DocStatus;
  notes: string | null;
  cancelReason: string | null;
  entryVisibility: EntryVisibility;
  version: number;
};

/** The store's opening balances, suppliers then customers, by party name. */
export async function listOpeningBalances(
  ctx: OpeningBalanceScope,
  params: OpeningBalanceListParams = {},
): Promise<OpeningBalanceRow[]> {
  const partyName = sql<string>`coalesce(${suppliers.name}, ${customers.name})`;
  return ctx.db
    .select({
      id: openingBalances.id,
      docNumber: openingBalances.docNumber,
      partyType: openingBalances.partyType,
      partyId: openingBalances.partyId,
      partyName,
      asOfDate: openingBalances.asOfDate,
      direction: openingBalances.direction,
      amount: openingBalances.amount,
      paidTotal: openingBalances.paidTotal,
      balanceDue: openingBalances.balanceDue,
      paymentStatus: openingBalances.paymentStatus,
      status: openingBalances.status,
      notes: openingBalances.notes,
      cancelReason: openingBalances.cancelReason,
      entryVisibility: openingBalances.entryVisibility,
      version: openingBalances.version,
    })
    .from(openingBalances)
    .leftJoin(
      suppliers,
      and(
        eq(openingBalances.partyType, "supplier"),
        eq(suppliers.id, openingBalances.partyId),
        scopeOrg(suppliers, ctx),
      ),
    )
    .leftJoin(
      customers,
      and(
        eq(openingBalances.partyType, "customer"),
        eq(customers.id, openingBalances.partyId),
        scopeOrg(customers, ctx),
      ),
    )
    .where(
      and(
        scopeStore(openingBalances, ctx),
        scopeEntryVisibility(openingBalances, ctx),
        params.partyType ? eq(openingBalances.partyType, params.partyType) : undefined,
        params.includeCancelled ? undefined : ne(openingBalances.status, "cancelled"),
      ),
    )
    .orderBy(sql`${openingBalances.partyType} desc`, asc(partyName), asc(openingBalances.docNumber));
}
