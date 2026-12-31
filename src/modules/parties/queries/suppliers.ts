// Supplier reads: the list, one record and the picker search. Callers authorize (`party.read`).
import "server-only";
import { and, asc, count, desc, eq } from "drizzle-orm";
import type { TableSort } from "@/components/shared/data-table/search-params";
import type { Db, Tx } from "@/core/db";
import { scopeOrg } from "@/core/db/scope";
import { isId } from "@/core/ids";
import { suppliers } from "../schema";
import type { SupplierOption } from "../types";
import { partySearch, prefixFirst, statusFilter } from "./filters";

type OrgScope = { db: Db | Tx; orgId: string };

export type Supplier = typeof suppliers.$inferSelect;

export const SUPPLIER_SORT_IDS = ["name", "code"] as const;

export type SupplierListParams = {
  search?: string;
  /** `active` or `inactive`. */
  status?: string;
  sort?: TableSort | null;
  /** 1-based. */
  page?: number;
  pageSize?: number;
};

const SEARCH_COLUMNS = [suppliers.name, suppliers.code, suppliers.contactPerson, suppliers.gstin, suppliers.phone];

/** One page of suppliers and the number of matches. */
export async function listSuppliers(
  ctx: OrgScope,
  params: SupplierListParams = {},
): Promise<{ rows: Supplier[]; total: number }> {
  const pageSize = params.pageSize ?? 25;
  const where = and(
    scopeOrg(suppliers, ctx),
    partySearch(params.search, SEARCH_COLUMNS, suppliers.phone),
    statusFilter(suppliers.isActive, params.status),
  );
  const column = params.sort?.id === "code" ? suppliers.code : suppliers.name;
  const [rows, [total]] = await Promise.all([
    ctx.db
      .select()
      .from(suppliers)
      .where(where)
      .orderBy(params.sort?.desc ? desc(column) : asc(column), asc(suppliers.id))
      .limit(pageSize)
      .offset((Math.max(1, params.page ?? 1) - 1) * pageSize),
    ctx.db.select({ value: count() }).from(suppliers).where(where),
  ]);
  return { rows, total: total?.value ?? 0 };
}

/** One supplier, or null when it is not a supplier of the organization. */
export async function getSupplier(ctx: OrgScope, id: string): Promise<Supplier | null> {
  if (!isId(id)) return null;
  const [row] = await ctx.db
    .select()
    .from(suppliers)
    .where(and(scopeOrg(suppliers, ctx), eq(suppliers.id, id)));
  return row ?? null;
}

/** Active suppliers for pickers, matched by name, code, GSTIN or phone. */
export async function searchSuppliers(
  ctx: OrgScope,
  query: string,
  { limit = 20 }: { limit?: number } = {},
): Promise<SupplierOption[]> {
  const term = query.trim();
  return ctx.db
    .select({ id: suppliers.id, name: suppliers.name, phone: suppliers.phone, stateCode: suppliers.stateCode })
    .from(suppliers)
    .where(
      and(scopeOrg(suppliers, ctx), eq(suppliers.isActive, true), partySearch(term, SEARCH_COLUMNS, suppliers.phone)),
    )
    .orderBy(...(term ? [prefixFirst(suppliers.name, term)] : []), asc(suppliers.name), asc(suppliers.id))
    .limit(limit);
}
