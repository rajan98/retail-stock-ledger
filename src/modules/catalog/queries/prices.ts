import "server-only";
import { and, desc, eq, isNull, ne, or } from "drizzle-orm";
import { users } from "@/core/auth/schema";
import { hasPermission, type Permission } from "@/core/auth/permissions";
import type { EntryView } from "@/core/auth/types";
import type { Db, Tx } from "@/core/db";
import { scopeEntryVisibility, scopeOrg, scopeStore } from "@/core/db/scope";
import { itemPriceHistory, storeItems } from "../schema";

/** The current store's pricing and stock settings of an item, or null when none are saved yet. */
export async function getStoreItem(ctx: { db: Db | Tx; orgId: string; storeId: string | null }, itemId: string) {
  const [row] = await ctx.db
    .select()
    .from(storeItems)
    .where(and(scopeStore(storeItems, ctx), eq(storeItems.itemId, itemId)));
  return row ?? null;
}

type HistoryScope = {
  db: Db | Tx;
  orgId: string;
  storeId: string | null;
  entryView: EntryView;
  permissions: ReadonlySet<Permission>;
};

/**
 * Newest price changes of an item: organization-wide MRP and the current store's prices, restricted to the entry
 * view. Purchase rates need `cost.view`.
 */
export async function listPriceHistory(ctx: HistoryScope, itemId: string, limit = 200) {
  return ctx.db
    .select({
      id: itemPriceHistory.id,
      priceType: itemPriceHistory.priceType,
      oldValue: itemPriceHistory.oldValue,
      newValue: itemPriceHistory.newValue,
      effectiveDate: itemPriceHistory.effectiveDate,
      source: itemPriceHistory.source,
      createdAt: itemPriceHistory.createdAt,
      changedByName: users.name,
    })
    .from(itemPriceHistory)
    .leftJoin(users, eq(users.id, itemPriceHistory.changedBy))
    .where(
      and(
        scopeOrg(itemPriceHistory, ctx),
        eq(itemPriceHistory.itemId, itemId),
        ctx.storeId
          ? or(isNull(itemPriceHistory.storeId), eq(itemPriceHistory.storeId, ctx.storeId))
          : isNull(itemPriceHistory.storeId),
        scopeEntryVisibility(itemPriceHistory, ctx),
        hasPermission(ctx, "cost.view") ? undefined : ne(itemPriceHistory.priceType, "purchase"),
      ),
    )
    .orderBy(desc(itemPriceHistory.createdAt), desc(itemPriceHistory.id))
    .limit(limit);
}

export type PriceHistoryRow = Awaited<ReturnType<typeof listPriceHistory>>[number];
