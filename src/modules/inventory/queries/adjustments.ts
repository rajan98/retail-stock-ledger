// Reads of stock adjustments (and opening stock), and the units a document line can be entered in.
import "server-only";
import { and, asc, count, desc, eq, gte, ilike, inArray, lte, or, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import type { TableSort } from "@/components/shared/data-table/search-params";
import type { ItemUnitOption } from "@/components/shared/document/lines-editor";
import { stripCostFields } from "@/core/auth/cost-visibility";
import type { Permission } from "@/core/auth/permissions";
import type { EntryView } from "@/core/auth/types";
import type { Db, Tx } from "@/core/db";
import { DOC_STATUSES, type DocStatus, type EntryVisibility } from "@/core/db/columns";
import { containsPattern } from "@/core/db/like";
import { items, itemUnitConversions, units, users } from "@/core/db/schema";
import { scopeEntryVisibility, scopeOrg, scopeStore } from "@/core/db/scope";
import { stockAdjustmentLines, stockAdjustments } from "../schema";
import { ADJUSTMENT_REASONS, type AdjustmentReason, type LineDirection } from "../types";

export type AdjustmentScope = {
  db: Db | Tx;
  orgId: string;
  storeId: string | null;
  entryView: EntryView;
};

export type ItemUnits = {
  name: string;
  trackStock: boolean;
  /** The base unit first, then the conversions by code. */
  units: ItemUnitOption[];
};

/** Base unit and conversions of items of the organization, keyed by item id; other ids are absent. */
export async function listItemUnitOptions(
  ctx: { db: Db | Tx; orgId: string },
  itemIds: string[],
): Promise<Map<string, ItemUnits>> {
  const ids = [...new Set(itemIds)].filter((id) => z.uuid().safeParse(id).success);
  if (ids.length === 0) return new Map();
  const found = await ctx.db
    .select({
      id: items.id,
      name: items.name,
      trackStock: items.trackStock,
      baseUnitId: items.baseUnitId,
      baseUnitCode: units.code,
    })
    .from(items)
    .innerJoin(units, eq(units.id, items.baseUnitId))
    .where(and(scopeOrg(items, ctx), inArray(items.id, ids)));
  const result = new Map<string, ItemUnits>(
    found.map((item) => [
      item.id,
      {
        name: item.name,
        trackStock: item.trackStock,
        units: [{ unitId: item.baseUnitId, code: item.baseUnitCode, factorToBase: "1", isBase: true }],
      },
    ]),
  );
  if (result.size === 0) return result;
  const conversions = await ctx.db
    .select({
      itemId: itemUnitConversions.itemId,
      unitId: itemUnitConversions.unitId,
      code: units.code,
      factorToBase: itemUnitConversions.factorToBase,
    })
    .from(itemUnitConversions)
    .innerJoin(units, eq(units.id, itemUnitConversions.unitId))
    .where(inArray(itemUnitConversions.itemId, [...result.keys()]))
    .orderBy(asc(units.code));
  for (const { itemId, ...conversion } of conversions) {
    result.get(itemId)!.units.push({ ...conversion, isBase: false });
  }
  return result;
}

export const ADJUSTMENT_SORT_IDS = ["date", "number"] as const;

export type AdjustmentListParams = {
  /** Matches the number or the notes. */
  search?: string;
  status?: string;
  reason?: string;
  /** Business dates, both included. */
  from?: string;
  to?: string;
  sort?: TableSort | null;
  /** 1-based. */
  page?: number;
  pageSize?: number;
};

export type AdjustmentListRow = {
  id: string;
  docNumber: string | null;
  adjustmentDate: string;
  reason: AdjustmentReason;
  status: DocStatus;
  lineCount: number;
  notes: string | null;
  entryVisibility: EntryVisibility;
};

const isDate = (value: string | undefined): value is string => z.iso.date().safeParse(value).success;
const isOneOf = <T extends string>(values: readonly T[], value: string | undefined): value is T =>
  values.includes(value as T);

/** One page of the store's adjustments within the entry view, newest first by default. */
export async function listAdjustments(
  ctx: AdjustmentScope,
  params: AdjustmentListParams = {},
): Promise<{ rows: AdjustmentListRow[]; total: number }> {
  const pageSize = params.pageSize ?? 25;
  const search = params.search?.trim();
  const where = and(
    scopeStore(stockAdjustments, ctx),
    scopeEntryVisibility(stockAdjustments, ctx),
    search
      ? or(
          ilike(stockAdjustments.docNumber, containsPattern(search)),
          ilike(stockAdjustments.notes, containsPattern(search)),
        )
      : undefined,
    isOneOf(DOC_STATUSES, params.status) ? eq(stockAdjustments.status, params.status) : undefined,
    isOneOf(ADJUSTMENT_REASONS, params.reason) ? eq(stockAdjustments.reason, params.reason) : undefined,
    isDate(params.from) ? gte(stockAdjustments.adjustmentDate, params.from) : undefined,
    isDate(params.to) ? lte(stockAdjustments.adjustmentDate, params.to) : undefined,
  );
  const column = params.sort?.id === "number" ? stockAdjustments.docNumber : stockAdjustments.adjustmentDate;
  const direction = !params.sort || params.sort.desc ? desc : asc;
  const order: SQL[] = [direction(column), desc(stockAdjustments.createdAt), desc(stockAdjustments.id)];

  const [rows, [total]] = await Promise.all([
    ctx.db
      .select({
        id: stockAdjustments.id,
        docNumber: stockAdjustments.docNumber,
        adjustmentDate: stockAdjustments.adjustmentDate,
        reason: stockAdjustments.reason,
        status: stockAdjustments.status,
        notes: stockAdjustments.notes,
        entryVisibility: stockAdjustments.entryVisibility,
        lineCount: count(stockAdjustmentLines.id),
      })
      .from(stockAdjustments)
      .leftJoin(stockAdjustmentLines, eq(stockAdjustmentLines.adjustmentId, stockAdjustments.id))
      .where(where)
      .groupBy(stockAdjustments.id)
      .orderBy(...order)
      .limit(pageSize)
      .offset((Math.max(1, params.page ?? 1) - 1) * pageSize),
    ctx.db.select({ value: count() }).from(stockAdjustments).where(where),
  ]);
  return { rows, total: total?.value ?? 0 };
}

export type AdjustmentLineRow = {
  id: string;
  lineNo: number;
  itemId: string;
  itemName: string;
  itemSku: string;
  baseUnitCode: string;
  direction: LineDirection;
  qty: string;
  unitId: string;
  unitCode: string;
  conversionFactor: string;
  baseQty: string;
  /** Entered cost per base unit (inward lines); null without `cost.view`. */
  unitCost: string | null;
  notes: string | null;
};

export type AdjustmentDetail = {
  id: string;
  docNumber: string | null;
  adjustmentDate: string;
  reason: AdjustmentReason;
  status: DocStatus;
  notes: string | null;
  entryVisibility: EntryVisibility;
  version: number;
  createdAt: Date;
  createdByName: string | null;
  postedAt: Date | null;
  postedByName: string | null;
  cancelledAt: Date | null;
  cancelReason: string | null;
  lines: AdjustmentLineRow[];
};

/** One adjustment of the store within the entry view, or null. Costs need `cost.view`. */
export async function getAdjustment(
  ctx: AdjustmentScope & { permissions: ReadonlySet<Permission> },
  id: string,
): Promise<AdjustmentDetail | null> {
  if (!z.uuid().safeParse(id).success) return null;
  const creator = alias(users, "creator");
  const poster = alias(users, "poster");
  const [header] = await ctx.db
    .select({
      id: stockAdjustments.id,
      docNumber: stockAdjustments.docNumber,
      adjustmentDate: stockAdjustments.adjustmentDate,
      reason: stockAdjustments.reason,
      status: stockAdjustments.status,
      notes: stockAdjustments.notes,
      entryVisibility: stockAdjustments.entryVisibility,
      version: stockAdjustments.version,
      createdAt: stockAdjustments.createdAt,
      createdByName: creator.name,
      postedAt: stockAdjustments.postedAt,
      postedByName: poster.name,
      cancelledAt: stockAdjustments.cancelledAt,
      cancelReason: stockAdjustments.cancelReason,
    })
    .from(stockAdjustments)
    .leftJoin(creator, eq(creator.id, stockAdjustments.createdBy))
    .leftJoin(poster, eq(poster.id, stockAdjustments.postedBy))
    .where(
      and(scopeStore(stockAdjustments, ctx), scopeEntryVisibility(stockAdjustments, ctx), eq(stockAdjustments.id, id)),
    );
  if (!header) return null;

  const unit = alias(units, "line_unit");
  const lines = await ctx.db
    .select({
      id: stockAdjustmentLines.id,
      lineNo: stockAdjustmentLines.lineNo,
      itemId: stockAdjustmentLines.itemId,
      itemName: items.name,
      itemSku: items.sku,
      baseUnitCode: units.code,
      direction: stockAdjustmentLines.direction,
      qty: stockAdjustmentLines.qty,
      unitId: stockAdjustmentLines.unitId,
      unitCode: unit.code,
      conversionFactor: stockAdjustmentLines.conversionFactor,
      baseQty: stockAdjustmentLines.baseQty,
      unitCost: stockAdjustmentLines.unitCost,
      notes: stockAdjustmentLines.notes,
    })
    .from(stockAdjustmentLines)
    .innerJoin(items, and(eq(items.id, stockAdjustmentLines.itemId), scopeOrg(items, ctx)))
    .innerJoin(units, eq(units.id, items.baseUnitId))
    .innerJoin(unit, eq(unit.id, stockAdjustmentLines.unitId))
    .where(eq(stockAdjustmentLines.adjustmentId, header.id))
    .orderBy(asc(stockAdjustmentLines.lineNo));
  return { ...header, lines: stripCostFields(ctx, lines, ["unitCost"]) };
}
