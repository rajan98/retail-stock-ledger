// Stock list, item stock card and on-hand figures of the item list (spec modules/inventory §4, spec 06 §5.5).
import "server-only";
import { and, asc, count, eq, inArray, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { TableSort } from "@/components/shared/data-table/search-params";
import { stripCostFields } from "@/core/auth/cost-visibility";
import type { Permission } from "@/core/auth/permissions";
import type { EntryView } from "@/core/auth/types";
import type { Db, Tx } from "@/core/db";
import { brands, items, stockAdjustments, stockCounts, storeItems, units } from "@/core/db/schema";
import { scopeEntryVisibility, scopeOrg, scopeStore } from "@/core/db/scope";
import { DOC_TYPE_LABELS, type DocType } from "@/core/documents/types";
import { D } from "@/core/money";
import { categoryTree, findItemIds, getItem } from "@/modules/catalog";
import { stockBalances } from "../schema";
import type { StockStatus } from "../types";
import { findItemsWithHiddenMovements, listItemMovements, type StockMovementRow } from "./movements";

type StockScope = {
  db: Db | Tx;
  orgId: string;
  storeId: string | null;
  entryView: EntryView;
  permissions: ReadonlySet<Permission>;
};

export const STOCK_SORT_IDS = ["name", "sku", "onHand"] as const;
type StockSortId = (typeof STOCK_SORT_IDS)[number];

/** Above any expected catalog size, so filters see every match of a text search. */
const SEARCH_LIMIT = 10_000;

export type StockListParams = {
  search?: string;
  brandId?: string;
  /** Includes the items of its subcategories. */
  categoryId?: string;
  /** `low`: at or below the reorder level; `out`: zero or less; `negative`: below zero; `ok`: none of these. */
  status?: string;
  sort?: TableSort | null;
  /** 1-based. */
  page?: number;
  pageSize?: number;
};

export type StockListRow = {
  itemId: string;
  name: string;
  sku: string;
  brandName: string | null;
  baseUnitCode: string;
  isActive: boolean;
  trackStock: boolean;
  /** Physical stock in the base unit (both entry classes). */
  qtyOnHand: string;
  reorderLevel: string | null;
  sellingPrice: string | null;
  mrp: string | null;
  status: StockStatus;
  /** Cost fields: null without `cost.view`, and for items with movements outside the entry view. */
  avgCost: string | null;
  stockValue: string | null;
  /** Null for items with movements outside the entry view. */
  lastPurchaseDate: string | null;
  lastSaleDate: string | null;
};

export type StockCardMovement = StockMovementRow & {
  /** Kind of the source document, e.g. "Stock count". */
  docLabel: string;
  docNumber: string | null;
  /** Path of the source document below the store, or null when it has no screen yet. */
  docPath: string | null;
};

export type ItemStockCard = {
  item: { id: string; name: string; sku: string; baseUnitCode: string; trackStock: boolean };
  stock: StockListRow;
  movements: { rows: StockCardMovement[]; total: number };
};

/** The worst status that applies: negative, then out, then low. */
export function stockStatusOf(qtyOnHand: string, reorderLevel: string | null): StockStatus {
  const qty = D(qtyOnHand);
  if (qty.lt(0)) return "negative";
  if (qty.lte(0)) return "out";
  if (reorderLevel !== null && qty.lte(reorderLevel)) return "low";
  return "ok";
}

const onHand = sql<string>`coalesce(${stockBalances.qtyOnHand}, 0)`;

// The statuses of spec modules/inventory §2.7: `low` includes items that are out or negative.
const STATUS_CONDITIONS: Record<StockStatus, SQL> = {
  negative: sql`${onHand} < 0`,
  out: sql`${onHand} <= 0`,
  low: sql`${onHand} <= ${storeItems.reorderLevel}`,
  ok: sql`(${onHand} > 0 and (${storeItems.reorderLevel} is null or ${onHand} > ${storeItems.reorderLevel}))`,
};

/** Items the stock list shows: tracked, and active or still holding stock. */
const listed = sql`(${items.isActive} or ${onHand} <> 0)`;

const stockedItems = (ctx: StockScope) => and(scopeOrg(items, ctx), eq(items.trackStock, true), listed);

const balanceJoin = (ctx: StockScope) => and(eq(stockBalances.itemId, items.id), scopeStore(stockBalances, ctx));
const storeItemJoin = (ctx: StockScope) => and(eq(storeItems.itemId, items.id), scopeStore(storeItems, ctx));

/** Item ids matching `where`, with the joins the status conditions need. */
const selectIds = (ctx: StockScope, where: SQL | undefined) =>
  ctx.db
    .select({ id: items.id })
    .from(items)
    .leftJoin(stockBalances, balanceJoin(ctx))
    .leftJoin(storeItems, storeItemJoin(ctx))
    .where(where);

function orderBy(sort: TableSort | null | undefined): SQL[] {
  const columns: Record<StockSortId, SQL> = { name: sql`${items.name}`, sku: sql`${items.sku}`, onHand };
  const column = columns[(sort?.id as StockSortId) ?? "name"] ?? columns.name;
  return [sort?.desc ? sql`${column} desc` : sql`${column} asc`, asc(items.name), asc(items.id)];
}

const rowColumns = {
  itemId: items.id,
  name: items.name,
  sku: items.sku,
  brandName: brands.name,
  baseUnitCode: units.code,
  isActive: items.isActive,
  trackStock: items.trackStock,
  qtyOnHand: onHand,
  reorderLevel: storeItems.reorderLevel,
  sellingPrice: storeItems.sellingPrice,
  mrp: items.mrp,
  avgCost: stockBalances.avgCost,
  stockValue: stockBalances.stockValue,
  lastPurchaseDate: stockBalances.lastPurchaseDate,
  lastSaleDate: stockBalances.lastSaleDate,
};

async function selectRows(
  ctx: StockScope,
  where: SQL | undefined,
  order: SQL[],
  limit: number,
  offset: number,
): Promise<StockListRow[]> {
  const rows = await ctx.db
    .select(rowColumns)
    .from(items)
    .innerJoin(units, eq(units.id, items.baseUnitId))
    .leftJoin(brands, and(eq(brands.id, items.brandId), scopeOrg(brands, ctx)))
    .leftJoin(stockBalances, balanceJoin(ctx))
    .leftJoin(storeItems, storeItemJoin(ctx))
    .where(and(scopeOrg(items, ctx), where))
    .orderBy(...order)
    .limit(limit)
    .offset(offset);
  const hidden = await findItemsWithHiddenMovements(
    ctx,
    rows.map((row) => row.itemId),
  );
  const visible = rows.map((row) => {
    const result: StockListRow = { ...row, status: stockStatusOf(row.qtyOnHand, row.reorderLevel) };
    if (!hidden.has(row.itemId)) return result;
    return { ...result, avgCost: null, stockValue: null, lastPurchaseDate: null, lastSaleDate: null };
  });
  return stripCostFields(ctx, visible, ["avgCost", "stockValue"]);
}

const countRows = async (ctx: StockScope, where: SQL | undefined) => {
  const [total] = await ctx.db
    .select({ value: count() })
    .from(items)
    .leftJoin(stockBalances, balanceJoin(ctx))
    .leftJoin(storeItems, storeItemJoin(ctx))
    .where(where);
  return total?.value ?? 0;
};

const isId = (value: string | undefined): value is string => z.uuid().safeParse(value).success;

/** One page of the current store's stock. A search without a chosen sort keeps the search ranking. */
export async function getStockList(
  ctx: StockScope,
  params: StockListParams = {},
): Promise<{ rows: StockListRow[]; total: number }> {
  const pageSize = params.pageSize ?? 25;
  const offset = (Math.max(1, params.page ?? 1) - 1) * pageSize;
  const search = params.search?.trim();
  const ranked = search ? await findItemIds(ctx, search, SEARCH_LIMIT) : null;
  if (ranked && ranked.length === 0) return { rows: [], total: 0 };

  const where = and(
    stockedItems(ctx),
    ranked ? inArray(items.id, ranked) : undefined,
    isId(params.brandId) ? eq(items.brandId, params.brandId) : undefined,
    isId(params.categoryId) ? inArray(items.categoryId, await categoryTree(ctx, params.categoryId)) : undefined,
    Object.hasOwn(STATUS_CONDITIONS, params.status ?? "") ? STATUS_CONDITIONS[params.status as StockStatus] : undefined,
  );

  if (ranked && !params.sort) {
    const matches = await selectIds(ctx, where);
    const rank = new Map(ranked.map((id, index) => [id, index]));
    const pageIds = matches
      .map((m) => m.id)
      .sort((a, b) => rank.get(a)! - rank.get(b)!)
      .slice(offset, offset + pageSize);
    const rows = pageIds.length ? await selectRows(ctx, inArray(items.id, pageIds), orderBy(null), pageSize, 0) : [];
    rows.sort((a, b) => rank.get(a.itemId)! - rank.get(b.itemId)!);
    return { rows, total: matches.length };
  }

  const [rows, total] = await Promise.all([
    selectRows(ctx, where, orderBy(params.sort), pageSize, offset),
    countRows(ctx, where),
  ]);
  return { rows, total };
}

/** Ids of the current store's items at or below their reorder level, for the item list's low-stock filter. */
export async function listLowStockItemIds(ctx: StockScope): Promise<string[]> {
  const rows = await selectIds(ctx, and(stockedItems(ctx), STATUS_CONDITIONS.low));
  return rows.map((row) => row.id);
}

/** Physical stock of the tracked items among `itemIds` in the current store, keyed by item id. */
export async function getOnHandQuantities(ctx: StockScope, itemIds: string[]): Promise<Record<string, string>> {
  const ids = itemIds.filter(isId);
  if (ids.length === 0) return {};
  const rows = await ctx.db
    .select({ itemId: items.id, qtyOnHand: onHand })
    .from(items)
    .leftJoin(stockBalances, and(eq(stockBalances.itemId, items.id), scopeStore(stockBalances, ctx)))
    .where(and(scopeOrg(items, ctx), eq(items.trackStock, true), inArray(items.id, ids)));
  return Object.fromEntries(rows.map((row) => [row.itemId, row.qtyOnHand]));
}

const DOC_PATHS: Partial<Record<DocType, string>> = {
  opening_stock: "stock/adjustments",
  stock_adjustment: "stock/adjustments",
  stock_count: "stock/counts",
};

/** Numbers of the inventory documents behind the movements. */
async function documentNumbers(ctx: StockScope, movements: StockMovementRow[]): Promise<Map<string, string | null>> {
  const idsOf = (docTypes: DocType[]) => [
    ...new Set(movements.filter((m) => docTypes.includes(m.docType)).map((m) => m.docId)),
  ];
  const numbersOf = async (table: typeof stockCounts | typeof stockAdjustments, ids: string[]) =>
    ids.length
      ? await ctx.db
          .select({ id: table.id, docNumber: table.docNumber })
          .from(table)
          .where(and(scopeStore(table, ctx), scopeEntryVisibility(table, ctx), inArray(table.id, ids)))
      : [];
  const [counts, adjustments] = await Promise.all([
    numbersOf(stockCounts, idsOf(["stock_count"])),
    numbersOf(stockAdjustments, idsOf(["stock_adjustment", "opening_stock"])),
  ]);
  return new Map([...counts, ...adjustments].map((doc) => [doc.id, doc.docNumber]));
}

/** An item's stock in the current store with one page of its movements (newest first), or null if unknown. */
export async function getItemStockCard(
  ctx: StockScope,
  itemId: string,
  params: { page?: number; pageSize?: number } = {},
): Promise<ItemStockCard | null> {
  const item = await getItem(ctx, itemId);
  if (!item) return null;
  const [[stock], movements] = await Promise.all([
    selectRows(ctx, eq(items.id, item.id), orderBy(null), 1, 0),
    listItemMovements(ctx, item.id, params),
  ]);
  if (!stock) return null;
  const numbers = await documentNumbers(ctx, movements.rows);
  const rows = stripCostFields(ctx, movements.rows, ["unitCost", "value", "avgCostAfter"]).map<StockCardMovement>(
    (movement) => {
      const path = DOC_PATHS[movement.docType];
      return {
        ...movement,
        docLabel: DOC_TYPE_LABELS[movement.docType],
        docNumber: numbers.get(movement.docId) ?? null,
        docPath: path ? `${path}/${movement.docId}` : null,
      };
    },
  );
  return {
    item: {
      id: item.id,
      name: item.name,
      sku: item.sku,
      baseUnitCode: item.baseUnitCode,
      trackStock: item.trackStock,
    },
    stock,
    movements: { rows, total: movements.total },
  };
}
