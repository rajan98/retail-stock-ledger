import "server-only";
import { and, eq, inArray, sql, type SQL } from "drizzle-orm";
import type { RequestContext } from "@/core/context";
import { withTransaction, type Db, type Tx } from "@/core/db";
import { containsPattern } from "@/core/db/like";
import { scopeOrg, scopeStore } from "@/core/db/scope";
import { getSetting } from "@/core/settings";
import { normalizeAlias, searchTerms, type SearchTerm } from "../naming";
import { brands, itemAliases, items, storeItems, units } from "../schema";
import type { ItemSearchResult } from "../types";
import { getAliasNoiseWords } from "./aliases";

type OrgScope = { db: Db | Tx; orgId: string };

/** A search hit: the item, and the alias text when the match came from an alias. */
export type ItemHit = { id: string; alias: string | null };

type RankOptions = { limit: number; supplierId?: string | null; includeInactive: boolean };

/** Lowest `word_similarity` that counts as the same word with a typo ("fevicol" ~ "fevocol"). */
const TYPO_SIMILARITY = 0.4;

const isLongWord = (term: SearchTerm) => term.kind === "word" && term.text.length >= 3;

/** Rows worth scoring, using the trigram index of `column`: any long word, or any term if there is none. */
function candidateFilter(column: SQL, terms: SearchTerm[]): SQL {
  const longWords = terms.filter(isLongWord);
  const conditions = (longWords.length ? longWords : terms).flatMap((term) => [
    sql`${column} like ${containsPattern(term.text)}`,
    ...(term.kind === "word" && term.text.length >= 4 ? [sql`${term.text} <% ${column}`] : []),
  ]);
  return sql`(${sql.join(conditions, sql` or `)})`;
}

/** 0..1: how well one term matches `text` (`padded` is `text` with a space on both sides). */
function termScore(term: SearchTerm): SQL {
  const whole = containsPattern(` ${term.text} `);
  const prefix = containsPattern(` ${term.text}`);
  if (term.kind === "pack") return sql`(case when padded like ${whole} then 1 else 0 end)`;
  if (term.kind === "number") {
    return sql`(case when padded like ${whole} then 1 when padded like ${prefix} then 0.6 else 0 end)`;
  }
  const inside = term.text.length >= 3 ? sql`when padded like ${containsPattern(term.text)} then 0.8` : sql``;
  const exact = sql`case when padded like ${whole} then 1 when padded like ${prefix} then 0.95 ${inside} else 0 end`;
  if (term.text.length < 4) return sql`(${exact})`;
  return sql`greatest(${exact},
    case when word_similarity(${term.text}, text) >= ${TYPO_SIMILARITY}::float8
         then word_similarity(${term.text}, text) else 0 end)`;
}

/**
 * Item ids ranked for a query (spec modules/catalog §2.7): exact SKU > exact alias (same supplier first) >
 * trigram match of name, brand, shade or alias (every term counts, typos allowed) > brand name.
 */
async function rankItems(ctx: OrgScope, query: string, options: RankOptions): Promise<ItemHit[]> {
  const raw = query.trim().toLowerCase();
  if (!raw) return [];
  // A query of only noise words is searched as typed.
  const normalized = normalizeAlias(query, await getAliasNoiseWords(ctx)) || normalizeAlias(query);
  const terms = searchTerms(normalized);
  const supplierId = options.supplierId ?? null;
  const { orgId } = ctx;

  const hits: SQL[] = [
    sql`select ${items.id} as item_id, 5 as tier, 1::float8 as score, false as specific,
          null::timestamptz as recency, null::text as alias
        from ${items} where ${scopeOrg(items, ctx)} and lower(${items.sku}) = ${raw}`,
  ];
  if (raw.length >= 3) {
    // Partly typed SKU.
    const startsWith = containsPattern(raw).slice(1);
    hits.push(sql`select ${items.id}, 1, 0.9::float8, false, null::timestamptz, null::text
        from ${items} where ${scopeOrg(items, ctx)} and lower(${items.sku}) like ${startsWith}`);
  }

  if (terms.length > 0) {
    const minCoverage = terms.length === 1 ? TYPO_SIMILARITY : 0.5;
    const coverage = sql`(${sql.join(terms.map(termScore), sql` + `)})::float8 / ${terms.length}::int`;

    hits.push(
      // Exact alias: the given supplier's, then global (or any supplier's when none is given).
      sql`select ${itemAliases.itemId},
            case when ${itemAliases.supplierId} = ${supplierId}::uuid then 4
                 when ${itemAliases.supplierId} is null or ${supplierId}::uuid is null then 3 else 1 end,
            1::float8, ${itemAliases.supplierId} is not null, ${itemAliases.createdAt}, ${itemAliases.alias}
          from ${itemAliases}
          where ${scopeOrg(itemAliases, ctx)} and ${itemAliases.aliasNormalized} = ${normalized}`,
      // Fuzzy match on the item's search text and its aliases.
      sql`select item_id, 1,
            coverage + 0.1 * similarity(${normalized}, text)
              + case when supplier_id = ${supplierId}::uuid then 0.05 else 0 end,
            false, null::timestamptz, alias
          from (
            select item_id, supplier_id, alias, text, ${coverage} as coverage
            from (
              select item_id, supplier_id, alias, text, ' ' || text || ' ' as padded
              from (
                select ${items.id} as item_id, null::uuid as supplier_id, null::text as alias,
                    ${items.searchText} as text
                  from ${items}
                  where ${scopeOrg(items, ctx)} and ${candidateFilter(sql`${items.searchText}`, terms)}
                union all
                select ${itemAliases.itemId}, ${itemAliases.supplierId}, ${itemAliases.alias},
                    ${itemAliases.aliasNormalized}
                  from ${itemAliases}
                  where ${scopeOrg(itemAliases, ctx)}
                    and ${candidateFilter(sql`${itemAliases.aliasNormalized}`, terms)}
              ) texts
            ) padded_texts
            offset 0 -- compute the coverage once, not again in the outer filter
          ) scored
          where coverage >= ${minCoverage}::float8`,
      // The query names a brand.
      sql`select ${items.id}, 0, word_similarity(${normalized}, lower(${brands.name}))::float8, false,
            null::timestamptz, null::text
          from ${items}
          inner join ${brands} on ${brands.id} = ${items.brandId} and ${brands.orgId} = ${orgId}
          where ${scopeOrg(items, ctx)}
            and (lower(${brands.name}) like ${containsPattern(normalized)}
              or word_similarity(${normalized}, lower(${brands.name})) >= 0.6)`,
    );
  }

  const statement = sql`
    with hits (item_id, tier, score, specific, recency, alias) as (${sql.join(hits, sql` union all `)}),
    best as (
      select distinct on (item_id) * from hits
      order by item_id, tier desc, score desc, specific desc, recency desc nulls last, (alias is not null)
    )
    select best.item_id as id, best.alias as alias
    from best
    -- One primary-key lookup per hit: a plain join can scan every item per hit when statistics are stale.
    cross join lateral (
      select ${items.name} as name, ${items.isActive} as is_active
      from ${items} where ${items.id} = best.item_id and ${items.orgId} = ${orgId}
      offset 0
    ) item
    ${options.includeInactive ? sql`` : sql`where item.is_active`}
    order by best.tier desc, best.score desc, best.specific desc, best.recency desc nulls last,
      item.name, best.item_id
    limit ${options.limit}::int`;

  // The typo threshold of `<%` is set for this transaction only.
  return withTransaction(ctx, async (tx) => {
    await tx.execute(sql`select set_config('pg_trgm.word_similarity_threshold', ${String(TYPO_SIMILARITY)}, true)`);
    const rows = await tx.execute<ItemHit>(statement);
    return Array.from(rows, ({ id, alias }) => ({ id, alias }));
  });
}

/** Item ids matching a free-text query, best match first. Includes inactive items; callers filter. */
export async function findItemIds(ctx: OrgScope, query: string, limit: number): Promise<string[]> {
  const hits = await rankItems(ctx, query, { limit, includeInactive: true });
  return hits.map((hit) => hit.id);
}

/** Search results for ranked hits, in the same order, with the current store's price (none without a store). */
export async function describeItems(ctx: RequestContext, hits: ItemHit[]): Promise<ItemSearchResult[]> {
  if (hits.length === 0) return [];
  const rows = await ctx.db
    .select({
      id: items.id,
      name: items.name,
      sku: items.sku,
      brandName: brands.name,
      shade: items.shade,
      baseUnitCode: units.code,
      gstRate: items.gstRate,
      mrp: items.mrp,
      sellingPrice: storeItems.sellingPrice,
      priceIncludesTax: storeItems.priceIncludesTax,
      trackStock: items.trackStock,
    })
    .from(items)
    .innerJoin(units, eq(units.id, items.baseUnitId))
    .leftJoin(brands, and(eq(brands.id, items.brandId), scopeOrg(brands, ctx)))
    .leftJoin(storeItems, and(eq(storeItems.itemId, items.id), ctx.storeId ? scopeStore(storeItems, ctx) : sql`false`))
    .where(
      and(
        scopeOrg(items, ctx),
        inArray(
          items.id,
          hits.map((hit) => hit.id),
        ),
      ),
    );
  const byId = new Map(rows.map((row) => [row.id, row]));
  const defaultIncludesTax = await getSetting(ctx, "sales.default_price_includes_tax");
  return hits.flatMap(({ id, alias }) => {
    const row = byId.get(id);
    return row
      ? [{ ...row, priceIncludesTax: row.priceIncludesTax ?? defaultIncludesTax, matchedAlias: alias }]
      : [];
  });
}

/** Fuzzy item search by name, SKU, brand or alias for pickers and lists, with this store's price. */
export async function searchItems(
  ctx: RequestContext,
  query: string,
  options: { supplierId?: string | null; limit?: number; includeInactive?: boolean } = {},
): Promise<ItemSearchResult[]> {
  const hits = await rankItems(ctx, query, {
    supplierId: options.supplierId,
    limit: options.limit ?? 20,
    includeInactive: options.includeInactive ?? false,
  });
  return describeItems(ctx, hits);
}
