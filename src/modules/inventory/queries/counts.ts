// Stock count list and detail with the review's value impact (spec modules/inventory §2.6).
import "server-only";
import { and, asc, count, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { stripCostFields } from "@/core/auth/cost-visibility";
import { hasPermission } from "@/core/auth/permissions";
import type { RequestContext } from "@/core/context";
import type { DocStatus } from "@/core/db/columns";
import { items, units } from "@/core/db/schema";
import { scopeEntryVisibility, scopeOrg, scopeStore } from "@/core/db/scope";
import { isId } from "@/core/ids";
import { D, roundMoney, sum } from "@/core/money";
import { listBrands, listCategories } from "@/modules/catalog";
import { stockBalances, stockCountLines, stockCounts } from "../schema";
import { surplusUnitCost } from "../service/counts";
import type { CountScope } from "../types";
import { findItemsWithHiddenMovements } from "./movements";

export type CountListRow = {
  id: string;
  docNumber: string | null;
  countDate: string;
  status: DocStatus;
  scopeLabel: string;
  lineCount: number;
  countedCount: number;
};

export type CountLineView = {
  lineId: string;
  itemId: string;
  itemName: string;
  sku: string;
  unitCode: string;
  systemQty: string;
  countedQty: string | null;
  /** On hand when the quantity was entered. */
  expectedQty: string | null;
  differenceQty: string | null;
  /** Cost of the difference: from the posting, or (draft) the cost it would post at. Cost fields may be null. */
  unitCost: string | null;
  /** Signed: a shortage is negative. */
  value: string | null;
};

export type CountDetail = {
  id: string;
  docNumber: string | null;
  status: DocStatus;
  countDate: string;
  scope: CountScope;
  scopeLabel: string;
  notes: string | null;
  cancelReason: string | null;
  version: number;
  lines: CountLineView[];
  countedCount: number;
  differenceCount: number;
  /** Null without `cost.view` or when any difference's cost is hidden: never a partial total. */
  valueImpact: string | null;
};

/** "Category: Paint › Primer", "Brand: X", "All items" or "Selected items". */
async function scopeLabeller(ctx: RequestContext) {
  const [categories, brands] = await Promise.all([listCategories(ctx), listBrands(ctx)]);
  const categoryPaths = new Map(categories.map((c) => [c.id, c.path]));
  const brandNames = new Map(brands.map((b) => [b.id, b.name]));
  return (scope: CountScope, scopeRef: string | null): string => {
    if (scope === "category") return `Category: ${categoryPaths.get(scopeRef!) ?? "—"}`;
    if (scope === "brand") return `Brand: ${brandNames.get(scopeRef!) ?? "—"}`;
    return scope === "all" ? "All items" : "Selected items";
  };
}

/** One page of the current store's counts in the entry view, newest first. */
export async function listCounts(
  ctx: RequestContext,
  params: { status?: string; page?: number; pageSize?: number } = {},
): Promise<{ rows: CountListRow[]; total: number }> {
  const pageSize = params.pageSize ?? 25;
  const offset = (Math.max(1, params.page ?? 1) - 1) * pageSize;
  const status = z.enum(["draft", "posted", "cancelled"]).safeParse(params.status);
  const where = and(
    scopeStore(stockCounts, ctx),
    scopeEntryVisibility(stockCounts, ctx),
    status.success ? eq(stockCounts.status, status.data) : undefined,
  );
  const [docs, [total], label] = await Promise.all([
    ctx.db
      .select()
      .from(stockCounts)
      .where(where)
      .orderBy(desc(stockCounts.countDate), desc(stockCounts.createdAt), desc(stockCounts.id))
      .limit(pageSize)
      .offset(offset),
    ctx.db.select({ value: count() }).from(stockCounts).where(where),
    scopeLabeller(ctx),
  ]);
  const totals = docs.length
    ? await ctx.db
        .select({
          countId: stockCountLines.countId,
          lines: count(),
          counted: count(stockCountLines.countedQty),
        })
        .from(stockCountLines)
        .where(
          inArray(
            stockCountLines.countId,
            docs.map((doc) => doc.id),
          ),
        )
        .groupBy(stockCountLines.countId)
    : [];
  const totalsOf = new Map(totals.map((t) => [t.countId, t]));
  return {
    rows: docs.map((doc) => ({
      id: doc.id,
      docNumber: doc.docNumber,
      countDate: doc.countDate,
      status: doc.status,
      scopeLabel: label(doc.scope, doc.scopeRef),
      lineCount: totalsOf.get(doc.id)?.lines ?? 0,
      countedCount: totalsOf.get(doc.id)?.counted ?? 0,
    })),
    total: total?.value ?? 0,
  };
}

/** One count of the current store and view with its lines, or null. */
export async function getCount(ctx: RequestContext, id: string): Promise<CountDetail | null> {
  if (!isId(id)) return null;
  const [doc] = await ctx.db
    .select()
    .from(stockCounts)
    .where(and(scopeStore(stockCounts, ctx), scopeEntryVisibility(stockCounts, ctx), eq(stockCounts.id, id)));
  if (!doc) return null;

  const rows = await ctx.db
    .select({
      line: stockCountLines,
      itemName: items.name,
      sku: items.sku,
      unitCode: units.code,
      avgCost: stockBalances.avgCost,
      lastPurchaseRate: stockBalances.lastPurchaseRate,
    })
    .from(stockCountLines)
    .innerJoin(items, and(eq(items.id, stockCountLines.itemId), scopeOrg(items, ctx)))
    .innerJoin(units, eq(units.id, items.baseUnitId))
    .leftJoin(stockBalances, and(eq(stockBalances.itemId, stockCountLines.itemId), scopeStore(stockBalances, ctx)))
    .where(eq(stockCountLines.countId, doc.id))
    .orderBy(asc(items.name), asc(items.id));

  const costVisible = hasPermission(ctx, "cost.view");
  const hidden = costVisible
    ? await findItemsWithHiddenMovements(
        ctx,
        rows.map((row) => row.line.itemId),
      )
    : new Set<string>();

  const lines = rows.map<CountLineView>(({ line, itemName, sku, unitCode, avgCost, lastPurchaseRate }) => {
    const difference = line.differenceQty === null ? null : D(line.differenceQty);
    let unitCost = line.unitCost;
    if (doc.status === "draft" && difference && !difference.isZero()) {
      const balance = avgCost === null ? undefined : { avgCost, lastPurchaseRate };
      unitCost = difference.gt(0) ? surplusUnitCost(balance) : (avgCost ?? "0");
    }
    if (hidden.has(line.itemId)) unitCost = null;
    const value = unitCost === null || difference === null ? null : roundMoney(difference.times(unitCost)).toFixed(2);
    return {
      lineId: line.id,
      itemId: line.itemId,
      itemName,
      sku,
      unitCode,
      systemQty: line.systemQty,
      countedQty: line.countedQty,
      expectedQty: line.expectedQty,
      differenceQty: line.differenceQty,
      unitCost,
      value,
    };
  });

  const differences = lines.filter((line) => line.differenceQty !== null && !D(line.differenceQty).isZero());
  const valueImpact =
    costVisible && differences.every((line) => line.value !== null)
      ? sum(differences.map((line) => line.value!)).toFixed(2)
      : null;
  const label = await scopeLabeller(ctx);
  return {
    id: doc.id,
    docNumber: doc.docNumber,
    status: doc.status,
    countDate: doc.countDate,
    scope: doc.scope,
    scopeLabel: label(doc.scope, doc.scopeRef),
    notes: doc.notes,
    cancelReason: doc.cancelReason,
    version: doc.version,
    lines: stripCostFields(ctx, lines, ["unitCost", "value"]),
    countedCount: lines.filter((line) => line.countedQty !== null).length,
    differenceCount: differences.length,
    valueImpact,
  };
}
