import "server-only";
import { and, asc, eq, isNull, or } from "drizzle-orm";
import type { Db, Tx } from "@/core/db";
import { scopeOrg } from "@/core/db/scope";
import { brands, categories, itemGroups, units } from "../schema";
import type { BrandOption, CategoryOption, ItemGroupOption, UnitOption } from "../types";

type OrgScope = { db: Db | Tx; orgId: string };

/** System units plus the organization's own; inactive ones only with `includeInactive`. */
export async function listUnits(
  ctx: OrgScope,
  { includeInactive = false }: { includeInactive?: boolean } = {},
): Promise<(UnitOption & { isActive: boolean })[]> {
  const rows = await ctx.db
    .select()
    .from(units)
    .where(
      and(or(isNull(units.orgId), eq(units.orgId, ctx.orgId)), includeInactive ? undefined : eq(units.isActive, true)),
    )
    .orderBy(asc(units.code));
  return rows.map((u) => ({
    id: u.id,
    code: u.code,
    name: u.name,
    allowsDecimal: u.allowsDecimal,
    isSystem: u.orgId === null,
    isActive: u.isActive,
  }));
}

export async function listBrands(ctx: OrgScope): Promise<BrandOption[]> {
  return ctx.db
    .select({ id: brands.id, name: brands.name, isActive: brands.isActive })
    .from(brands)
    .where(scopeOrg(brands, ctx))
    .orderBy(asc(brands.name));
}

/** Categories with their "Parent › Child" path, sorted for display. */
export async function listCategories(ctx: OrgScope): Promise<(CategoryOption & { sortOrder: number })[]> {
  const rows = await ctx.db.select().from(categories).where(scopeOrg(categories, ctx));
  const byId = new Map(rows.map((c) => [c.id, c]));
  const path = (id: string, depth = 0): string => {
    const category = byId.get(id)!;
    const parent = category.parentId && depth < 5 ? `${path(category.parentId, depth + 1)} › ` : "";
    return parent + category.name;
  };
  return rows
    .map((c) => ({
      id: c.id,
      name: c.name,
      parentId: c.parentId,
      path: path(c.id),
      sortOrder: c.sortOrder,
      defaultGstRate: c.defaultGstRate,
      isActive: c.isActive,
    }))
    .sort((a, b) => a.path.localeCompare(b.path));
}

export async function listItemGroups(ctx: OrgScope): Promise<ItemGroupOption[]> {
  return ctx.db
    .select({
      id: itemGroups.id,
      name: itemGroups.name,
      brandId: itemGroups.brandId,
      categoryId: itemGroups.categoryId,
      isActive: itemGroups.isActive,
    })
    .from(itemGroups)
    .where(scopeOrg(itemGroups, ctx))
    .orderBy(asc(itemGroups.name));
}
