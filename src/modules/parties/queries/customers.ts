// Customer reads: the list, one record and the picker search. Callers authorize (`party.read`).
import "server-only";
import { and, asc, count, desc, eq } from "drizzle-orm";
import type { TableSort } from "@/components/shared/data-table/search-params";
import type { Db, Tx } from "@/core/db";
import { scopeOrg } from "@/core/db/scope";
import { isId } from "@/core/ids";
import { customers } from "../schema";
import { CUSTOMER_TYPES, type CustomerOption, type CustomerType } from "../types";
import { partySearch, prefixFirst, statusFilter } from "./filters";

type OrgScope = { db: Db | Tx; orgId: string };

export type Customer = typeof customers.$inferSelect;

export const CUSTOMER_SORT_IDS = ["name", "code"] as const;

export type CustomerListParams = {
  search?: string;
  /** `active` or `inactive`. */
  status?: string;
  /** A customer type. */
  type?: string;
  sort?: TableSort | null;
  /** 1-based. */
  page?: number;
  pageSize?: number;
};

const SEARCH_COLUMNS = [customers.name, customers.code, customers.gstin, customers.phone];

const typeFilter = (type: string | undefined) =>
  (CUSTOMER_TYPES as readonly string[]).includes(type ?? "")
    ? eq(customers.customerType, type as CustomerType)
    : undefined;

/** One page of customers (the walk-in customer included) and the number of matches. */
export async function listCustomers(
  ctx: OrgScope,
  params: CustomerListParams = {},
): Promise<{ rows: Customer[]; total: number }> {
  const pageSize = params.pageSize ?? 25;
  const where = and(
    scopeOrg(customers, ctx),
    partySearch(params.search, SEARCH_COLUMNS, customers.phone),
    statusFilter(customers.isActive, params.status),
    typeFilter(params.type),
  );
  const column = params.sort?.id === "code" ? customers.code : customers.name;
  const [rows, [total]] = await Promise.all([
    ctx.db
      .select()
      .from(customers)
      .where(where)
      .orderBy(params.sort?.desc ? desc(column) : asc(column), asc(customers.id))
      .limit(pageSize)
      .offset((Math.max(1, params.page ?? 1) - 1) * pageSize),
    ctx.db.select({ value: count() }).from(customers).where(where),
  ]);
  return { rows, total: total?.value ?? 0 };
}

/** One customer, or null when it is not a customer of the organization. */
export async function getCustomer(ctx: OrgScope, id: string): Promise<Customer | null> {
  if (!isId(id)) return null;
  const [row] = await ctx.db
    .select()
    .from(customers)
    .where(and(scopeOrg(customers, ctx), eq(customers.id, id)));
  return row ?? null;
}

/** Active customers for pickers, matched by name, code, GSTIN or phone. */
export async function searchCustomers(
  ctx: OrgScope,
  query: string,
  { limit = 20 }: { limit?: number } = {},
): Promise<CustomerOption[]> {
  const term = query.trim();
  return ctx.db
    .select({
      id: customers.id,
      name: customers.name,
      phone: customers.phone,
      stateCode: customers.stateCode,
      isWalkIn: customers.isWalkIn,
      creditEnabled: customers.creditEnabled,
    })
    .from(customers)
    .where(
      and(scopeOrg(customers, ctx), eq(customers.isActive, true), partySearch(term, SEARCH_COLUMNS, customers.phone)),
    )
    .orderBy(...(term ? [prefixFirst(customers.name, term)] : []), asc(customers.name), asc(customers.id))
    .limit(limit);
}
