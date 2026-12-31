import "server-only";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { Db, Tx } from "@/core/db";
import { scopeOrg } from "@/core/db/scope";
import { getSetting } from "@/core/settings";
import { itemAliases, items } from "../schema";
import type { AliasSource } from "../types";

type OrgScope = { db: Db | Tx; orgId: string };

export type ItemAlias = {
  id: string;
  alias: string;
  /** Set for a supplier's name of the item. */
  supplierId: string | null;
  source: AliasSource;
  createdAt: Date;
};

/** The organization's words that alias matching ignores (setting `catalog.alias_noise_words`). */
export function getAliasNoiseWords(ctx: OrgScope): Promise<string[]> {
  return getSetting({ db: ctx.db, orgId: ctx.orgId, storeId: null }, "catalog.alias_noise_words");
}

/** Aliases of one item, oldest first. */
export async function listItemAliases(ctx: OrgScope, itemId: string): Promise<ItemAlias[]> {
  return ctx.db
    .select({
      id: itemAliases.id,
      alias: itemAliases.alias,
      supplierId: itemAliases.supplierId,
      source: itemAliases.source,
      createdAt: itemAliases.createdAt,
    })
    .from(itemAliases)
    .where(and(scopeOrg(itemAliases, ctx), eq(itemAliases.itemId, itemId)))
    .orderBy(asc(itemAliases.createdAt), asc(itemAliases.id));
}

/**
 * Active items whose alias equals `normalized`, preferred first: the given supplier's alias, then another supplier
 * or (without a supplier) any supplier's alias, newest first; global aliases rank above other suppliers'.
 */
export async function findAliasMatches(
  ctx: OrgScope,
  normalized: string,
  supplierId?: string | null,
): Promise<{ id: string; alias: string }[]> {
  const rank = supplierId
    ? sql`case when ${itemAliases.supplierId} = ${supplierId}::uuid then 0
               when ${itemAliases.supplierId} is null then 1 else 2 end`
    : sql`case when ${itemAliases.supplierId} is null then 1 else 0 end`;
  const rows = await ctx.db
    .select({ id: itemAliases.itemId, alias: itemAliases.alias })
    .from(itemAliases)
    .innerJoin(items, and(eq(items.id, itemAliases.itemId), scopeOrg(items, ctx), eq(items.isActive, true)))
    .where(and(scopeOrg(itemAliases, ctx), eq(itemAliases.aliasNormalized, normalized)))
    .orderBy(asc(rank), desc(itemAliases.createdAt), desc(itemAliases.id));
  // One entry per item: its best alias.
  return rows.filter((row, index) => rows.findIndex((other) => other.id === row.id) === index);
}
