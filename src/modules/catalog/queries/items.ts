import "server-only";
import { and, asc, count, eq, inArray, sql, type SQL } from "drizzle-orm";
import { alias, type AnyPgColumn } from "drizzle-orm/pg-core";
import { z } from "zod";
import type { TableSort } from "@/components/shared/data-table/search-params";
import type { Db, Tx } from "@/core/db";
import { scopeOrg } from "@/core/db/scope";
import { getSetting, resolveStoreProfile, type ResolvedStoreProfile } from "@/core/settings";
import { brands, items, itemUnitConversions, storeItems, units } from "../schema";
import { listCategories } from "./masters";
import { findItemIds } from "./search";

type ItemScope = { db: Db | Tx; orgId: string; storeId: string | null };

export const ITEM_SORT_IDS = ["name", "sku", "brand", "mrp", "price"] as const;
type ItemSortId = (typeof ITEM_SORT_IDS)[number];

/** Above any expected catalog size, so list filters see every match of a text search. */
const SEARCH_LIMIT = 10_000;

export type ItemListParams = {
  search?: string;
  brandId?: string;
  /** Includes the items of its subcategories. */
  categoryId?: string;
  groupId?: string;
  status?: string;
  /** Only these items (e.g. the low-stock ones the route got from inventory); empty matches nothing. */
  itemIds?: string[];
  sort?: TableSort | null;
  /** 1-based. */
  page?: number;
  pageSize?: number;
};

export type ItemListRow = {
  id: string;
  sku: string;
  name: string;
  brandName: string | null;
  shade: string | null;
  packSize: string | null;
  packUnitCode: string | null;
  baseUnitCode: string;
  hsnCode: string | null;
  mrp: string | null;
  isActive: boolean;
  /** This store's values. */
  sellingPrice: string | null;
  reorderLevel: string | null;
  /** 0 when the store has no pricing for the item yet. */
  storeVersion: number;
  conversions: { unitCode: string; factorToBase: string }[];
};

/** The catalog columns and field labels of the current store (spec 11 §4). */
export async function getStoreCatalogProfile(ctx: ItemScope): Promise<ResolvedStoreProfile> {
  const [profile, overrides] = await Promise.all([
    getSetting(ctx, "store.profile"),
    getSetting(ctx, "store.profile_overrides"),
  ]);
  return resolveStoreProfile(profile, overrides);
}

const isId = (value: string | undefined): value is string => z.uuid().safeParse(value).success;

/** The category and everything below it. */
export async function categoryTree(ctx: ItemScope, categoryId: string): Promise<string[]> {
  const all = await listCategories(ctx);
  const ids = new Set([categoryId]);
  for (let size = 0; size !== ids.size;) {
    size = ids.size;
    for (const category of all) if (category.parentId && ids.has(category.parentId)) ids.add(category.id);
  }
  return [...ids];
}

const storeItemJoin = (ctx: ItemScope) =>
  ctx.storeId
    ? and(eq(storeItems.itemId, items.id), eq(storeItems.orgId, ctx.orgId), eq(storeItems.storeId, ctx.storeId))
    : sql`false`;

function orderBy(sort: TableSort | null | undefined): SQL[] {
  const columns: Record<ItemSortId, AnyPgColumn> = {
    name: items.name,
    sku: items.sku,
    brand: brands.name,
    mrp: items.mrp,
    price: storeItems.sellingPrice,
  };
  const column = columns[(sort?.id as ItemSortId) ?? "name"] ?? items.name;
  const primary = sort?.desc ? sql`${column} desc nulls last` : sql`${column} asc nulls last`;
  return [primary, asc(items.name), asc(items.id)];
}

async function selectRows(ctx: ItemScope, where: SQL | undefined, order: SQL[], limit: number, offset: number) {
  const packUnit = alias(units, "pack_unit");
  const rows = await ctx.db
    .select({
      id: items.id,
      sku: items.sku,
      name: items.name,
      brandName: brands.name,
      shade: items.shade,
      packSize: items.packSize,
      packUnitCode: packUnit.code,
      baseUnitCode: units.code,
      hsnCode: items.hsnCode,
      mrp: items.mrp,
      isActive: items.isActive,
      sellingPrice: storeItems.sellingPrice,
      reorderLevel: storeItems.reorderLevel,
      storeVersion: storeItems.version,
    })
    .from(items)
    .innerJoin(units, eq(units.id, items.baseUnitId))
    .leftJoin(packUnit, eq(packUnit.id, items.packUnitId))
    .leftJoin(brands, eq(brands.id, items.brandId))
    .leftJoin(storeItems, storeItemJoin(ctx))
    .where(and(scopeOrg(items, ctx), where))
    .orderBy(...order)
    .limit(limit)
    .offset(offset);
  const conversions = rows.length
    ? await ctx.db
        .select({
          itemId: itemUnitConversions.itemId,
          unitCode: units.code,
          factorToBase: itemUnitConversions.factorToBase,
        })
        .from(itemUnitConversions)
        .innerJoin(units, eq(units.id, itemUnitConversions.unitId))
        .where(
          inArray(
            itemUnitConversions.itemId,
            rows.map((r) => r.id),
          ),
        )
        .orderBy(asc(units.code))
    : [];
  return rows.map<ItemListRow>((row) => ({
    ...row,
    storeVersion: row.storeVersion ?? 0,
    conversions: conversions
      .filter((c) => c.itemId === row.id)
      .map(({ unitCode, factorToBase }) => ({ unitCode, factorToBase })),
  }));
}

/** One page of the item list. A search without a chosen sort keeps the search ranking. */
export async function listItems(ctx: ItemScope, params: ItemListParams = {}) {
  const pageSize = params.pageSize ?? 25;
  const offset = (Math.max(1, params.page ?? 1) - 1) * pageSize;
  const search = params.search?.trim();
  const ranked = search ? await findItemIds(ctx, search, SEARCH_LIMIT) : null;
  if (ranked && ranked.length === 0) return { rows: [] as ItemListRow[], total: 0 };

  const where = and(
    ranked ? inArray(items.id, ranked) : undefined,
    params.itemIds ? inArray(items.id, params.itemIds) : undefined,
    isId(params.brandId) ? eq(items.brandId, params.brandId) : undefined,
    isId(params.categoryId) ? inArray(items.categoryId, await categoryTree(ctx, params.categoryId)) : undefined,
    isId(params.groupId) ? eq(items.itemGroupId, params.groupId) : undefined,
    params.status === "active" || params.status === "inactive"
      ? eq(items.isActive, params.status === "active")
      : undefined,
  );

  if (ranked && !params.sort) {
    const matches = await ctx.db
      .select({ id: items.id })
      .from(items)
      .where(and(scopeOrg(items, ctx), where));
    const rank = new Map(ranked.map((id, index) => [id, index]));
    const byRank = <T extends { id: string }>(a: T, b: T) => rank.get(a.id)! - rank.get(b.id)!;
    const pageIds = matches
      .sort(byRank)
      .slice(offset, offset + pageSize)
      .map((m) => m.id);
    const rows = pageIds.length ? await selectRows(ctx, inArray(items.id, pageIds), orderBy(null), pageSize, 0) : [];
    return { rows: rows.sort(byRank), total: matches.length };
  }

  const [rows, [total]] = await Promise.all([
    selectRows(ctx, where, orderBy(params.sort), pageSize, offset),
    ctx.db
      .select({ value: count() })
      .from(items)
      .where(and(scopeOrg(items, ctx), where)),
  ]);
  return { rows, total: total?.value ?? 0 };
}

/** One item with its unit codes and conversions, or null when it is not an item of the organization. */
export async function getItem(ctx: { db: Db | Tx; orgId: string }, itemId: string) {
  if (!isId(itemId)) return null;
  const packUnit = alias(units, "pack_unit");
  const [found] = await ctx.db
    .select({ item: items, baseUnitCode: units.code, packUnitCode: packUnit.code })
    .from(items)
    .innerJoin(units, eq(units.id, items.baseUnitId))
    .leftJoin(packUnit, eq(packUnit.id, items.packUnitId))
    .where(and(scopeOrg(items, ctx), eq(items.id, itemId)));
  if (!found) return null;
  const { item, baseUnitCode, packUnitCode } = found;
  const conversions = await ctx.db
    .select({
      id: itemUnitConversions.id,
      unitId: itemUnitConversions.unitId,
      unitCode: units.code,
      factorToBase: itemUnitConversions.factorToBase,
      isPurchaseDefault: itemUnitConversions.isPurchaseDefault,
      isSaleDefault: itemUnitConversions.isSaleDefault,
    })
    .from(itemUnitConversions)
    .innerJoin(units, eq(units.id, itemUnitConversions.unitId))
    .where(eq(itemUnitConversions.itemId, item.id))
    .orderBy(asc(units.code));
  return { ...item, baseUnitCode, packUnitCode, conversions };
}

export type ItemDetail = NonNullable<Awaited<ReturnType<typeof getItem>>>;
