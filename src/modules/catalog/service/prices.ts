// Prices (spec modules/catalog §2.8): every change of a current price goes through recordPriceChange.
import "server-only";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { RequestContext } from "@/core/context";
import { todayInStore } from "@/core/dates/dates";
import type { Db, EntryVisibility, Tx } from "@/core/db";
import { scopeOrg, scopeStore } from "@/core/db/scope";
import { AppError } from "@/core/errors";
import { D, roundMoney, roundRate } from "@/core/money";
import { getSetting } from "@/core/settings";
import { itemPriceHistory, items, storeItems } from "../schema";
import type { PriceSource, PriceType, StoreItemPricing } from "../types";
import { lockItem } from "./item-lock";

export type PriceChange = {
  itemId: string;
  priceType: PriceType;
  /** Decimal string. Null clears the current MRP or selling price; no history row is written then. */
  newValue: string | null;
  /** Business date of the change; defaults to today in the store. */
  effectiveDate?: string;
  source: PriceSource;
  sourceDocType?: string | null;
  sourceDocId?: string | null;
  supplierId?: string | null;
  /** Posting services pass the class of the source document (spec 11 §3). */
  entryVisibility?: EntryVisibility;
};

export type PriceChangeContext = Pick<RequestContext, "orgId" | "storeId" | "userId" | "storeTimezone">;

/** The last recorded purchase rate of the same item, store, supplier and entry class. */
async function lastPurchaseRate(tx: Tx, ctx: PriceChangeContext, change: PriceChange, visibility: EntryVisibility) {
  const [row] = await tx
    .select({ value: itemPriceHistory.newValue })
    .from(itemPriceHistory)
    .where(
      and(
        scopeStore(itemPriceHistory, ctx),
        eq(itemPriceHistory.itemId, change.itemId),
        eq(itemPriceHistory.priceType, "purchase"),
        change.supplierId ? eq(itemPriceHistory.supplierId, change.supplierId) : isNull(itemPriceHistory.supplierId),
        eq(itemPriceHistory.entryVisibility, visibility),
      ),
    )
    .orderBy(desc(itemPriceHistory.createdAt), desc(itemPriceHistory.id))
    .limit(1);
  return row?.value ?? null;
}

/**
 * Appends price history and updates the current value (MRP on the item, selling price on the store item; purchase
 * rates have history only). Does nothing and returns false when the value is unchanged. Callers authorize and audit.
 */
export async function recordPriceChange(tx: Tx, ctx: PriceChangeContext, change: PriceChange): Promise<boolean> {
  const { itemId, priceType } = change;
  const value = change.newValue === null ? null : (priceType === "mrp" ? roundMoney : roundRate)(change.newValue);
  if (value?.isNegative()) throw new AppError("VALIDATION", "A price cannot be negative.");
  const storeId = priceType === "mrp" ? null : ctx.storeId;
  if (priceType !== "mrp" && !storeId) throw new AppError("INTERNAL", `A ${priceType} price needs a store context`);
  const visibility = change.entryVisibility ?? "authorized";

  const item = await lockItem(tx, ctx.orgId, itemId);
  let current: string | null = item.mrp;
  if (priceType === "selling") {
    const [row] = await tx
      .select({ sellingPrice: storeItems.sellingPrice })
      .from(storeItems)
      .where(and(scopeStore(storeItems, ctx), eq(storeItems.itemId, itemId)));
    current = row?.sellingPrice ?? null;
  } else if (priceType === "purchase") {
    if (value === null) return false;
    current = await lastPurchaseRate(tx, ctx, change, visibility);
  }
  if (value === null ? current === null : current !== null && D(current).eq(value)) return false;
  const newValue = value?.toFixed() ?? null;

  if (priceType === "mrp") {
    await tx
      .update(items)
      .set({ mrp: newValue, version: sql`${items.version} + 1`, updatedBy: ctx.userId })
      .where(and(scopeOrg(items, ctx), eq(items.id, itemId)));
  } else if (priceType === "selling") {
    const priceIncludesTax = await getSetting(
      { db: tx, orgId: ctx.orgId, storeId },
      "sales.default_price_includes_tax",
    );
    await tx
      .insert(storeItems)
      .values({
        orgId: ctx.orgId,
        storeId: storeId!,
        itemId,
        sellingPrice: newValue,
        priceIncludesTax,
        createdBy: ctx.userId,
        updatedBy: ctx.userId,
      })
      .onConflictDoUpdate({
        target: [storeItems.storeId, storeItems.itemId],
        set: { sellingPrice: newValue, version: sql`${storeItems.version} + 1`, updatedBy: ctx.userId },
      });
  }

  if (newValue !== null) {
    await tx.insert(itemPriceHistory).values({
      orgId: ctx.orgId,
      storeId,
      itemId,
      priceType,
      oldValue: current,
      newValue,
      effectiveDate: change.effectiveDate ?? todayInStore(ctx),
      source: change.source,
      sourceDocType: change.sourceDocType ?? null,
      sourceDocId: change.sourceDocId ?? null,
      supplierId: change.supplierId ?? null,
      changedBy: ctx.userId,
      entryVisibility: visibility,
    });
  }
  return true;
}

/** Selling price, MRP, GST rate and tax-inclusive flag of one item in the current store; null if not found. */
export async function getStoreItemPricing(
  ctx: { db: Db | Tx; orgId: string; storeId: string | null },
  itemId: string,
): Promise<StoreItemPricing | null> {
  const [row] = await ctx.db
    .select({
      mrp: items.mrp,
      gstRate: items.gstRate,
      sellingPrice: storeItems.sellingPrice,
      minSellingPrice: storeItems.minSellingPrice,
      priceIncludesTax: storeItems.priceIncludesTax,
    })
    .from(items)
    .leftJoin(storeItems, and(scopeStore(storeItems, ctx), eq(storeItems.itemId, items.id)))
    .where(and(scopeOrg(items, ctx), eq(items.id, itemId)));
  if (!row) return null;
  return {
    itemId,
    mrp: row.mrp,
    gstRate: row.gstRate,
    sellingPrice: row.sellingPrice,
    minSellingPrice: row.minSellingPrice,
    priceIncludesTax: row.priceIncludesTax ?? (await getSetting(ctx, "sales.default_price_includes_tax")),
  };
}
