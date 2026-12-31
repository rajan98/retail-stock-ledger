// Movement lists for the item stock card and the "ledger effects" tab of documents.
import "server-only";
import { and, asc, count, desc, eq, inArray, ne, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { EntryView } from "@/core/auth/types";
import type { Db, EntryVisibility, Tx } from "@/core/db";
import { items, units } from "@/core/db/schema";
import { scopeEntryVisibility, scopeStore } from "@/core/db/scope";
import type { DocType } from "@/core/documents/types";
import { stockMovements } from "../schema";
import type { MovementType } from "../types";

export type MovementScope = { db: Db | Tx; orgId: string; storeId: string | null; entryView: EntryView };

export type StockMovementRow = {
  id: string;
  seq: number;
  itemId: string;
  itemName: string;
  itemSku: string;
  baseUnitCode: string;
  movementType: MovementType;
  qtyIn: string;
  qtyOut: string;
  businessDate: string;
  docType: DocType;
  docId: string;
  docLineId: string | null;
  reversesMovementId: string | null;
  entryVisibility: EntryVisibility;
  createdAt: Date;
  /**
   * Cost fields: callers strip them without `cost.view`. These and the running balance are null in a partial view
   * of an item that also has movements outside the view (spec 11 §3).
   */
  unitCost: string | null;
  value: string | null;
  balanceQtyAfter: string | null;
  avgCostAfter: string | null;
};

const isId = (value: string) => z.uuid().safeParse(value).success;

/** Items with movements outside the request's view, whose running balance and costs must not be shown. */
export async function findItemsWithHiddenMovements(ctx: MovementScope, itemIds: string[]): Promise<Set<string>> {
  if (ctx.entryView === "consolidated" || itemIds.length === 0) return new Set();
  const rows = await ctx.db
    .selectDistinct({ itemId: stockMovements.itemId })
    .from(stockMovements)
    .where(
      and(
        scopeStore(stockMovements, ctx),
        inArray(stockMovements.itemId, itemIds),
        ne(stockMovements.entryVisibility, ctx.entryView),
      ),
    );
  return new Set(rows.map((r) => r.itemId));
}

async function selectRows(
  ctx: MovementScope,
  where: SQL | undefined,
  order: SQL,
  page?: { limit: number; offset: number },
): Promise<StockMovementRow[]> {
  const query = ctx.db
    .select({
      id: stockMovements.id,
      seq: stockMovements.seq,
      itemId: stockMovements.itemId,
      itemName: items.name,
      itemSku: items.sku,
      baseUnitCode: units.code,
      movementType: stockMovements.movementType,
      qtyIn: stockMovements.qtyIn,
      qtyOut: stockMovements.qtyOut,
      businessDate: stockMovements.businessDate,
      docType: stockMovements.docType,
      docId: stockMovements.docId,
      docLineId: stockMovements.docLineId,
      reversesMovementId: stockMovements.reversesMovementId,
      entryVisibility: stockMovements.entryVisibility,
      createdAt: stockMovements.createdAt,
      unitCost: stockMovements.unitCost,
      value: stockMovements.value,
      balanceQtyAfter: stockMovements.balanceQtyAfter,
      avgCostAfter: stockMovements.avgCostAfter,
    })
    .from(stockMovements)
    .innerJoin(items, eq(items.id, stockMovements.itemId))
    .innerJoin(units, eq(units.id, items.baseUnitId))
    .where(and(scopeStore(stockMovements, ctx), scopeEntryVisibility(stockMovements, ctx), where))
    .orderBy(order)
    .$dynamic();
  const rows = await (page ? query.limit(page.limit).offset(page.offset) : query);
  const hidden = await findItemsWithHiddenMovements(ctx, [...new Set(rows.map((r) => r.itemId))]);
  return rows.map((row) =>
    hidden.has(row.itemId) ? { ...row, unitCost: null, value: null, balanceQtyAfter: null, avgCostAfter: null } : row,
  );
}

/** One page of an item's movements in the current store, newest first. */
export async function listItemMovements(
  ctx: MovementScope,
  itemId: string,
  params: { page?: number; pageSize?: number } = {},
): Promise<{ rows: StockMovementRow[]; total: number }> {
  if (!isId(itemId)) return { rows: [], total: 0 };
  const pageSize = params.pageSize ?? 25;
  const offset = (Math.max(1, params.page ?? 1) - 1) * pageSize;
  const where = eq(stockMovements.itemId, itemId);
  const [rows, [total]] = await Promise.all([
    selectRows(ctx, where, desc(stockMovements.seq), { limit: pageSize, offset }),
    ctx.db
      .select({ value: count() })
      .from(stockMovements)
      .where(and(scopeStore(stockMovements, ctx), scopeEntryVisibility(stockMovements, ctx), where)),
  ]);
  return { rows, total: total?.value ?? 0 };
}

/** Every movement of a document of the current store (including reversals), in the order written. */
export async function listDocumentMovements(
  ctx: MovementScope,
  docType: DocType,
  docId: string,
): Promise<StockMovementRow[]> {
  if (!isId(docId)) return [];
  const where = and(eq(stockMovements.docType, docType), eq(stockMovements.docId, docId));
  return selectRows(ctx, where, asc(stockMovements.seq));
}
