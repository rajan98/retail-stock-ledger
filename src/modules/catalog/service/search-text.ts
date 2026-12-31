// Rebuilds the normalized text that search and alias matching compare against.
import "server-only";
import { and, asc, eq, type SQL } from "drizzle-orm";
import type { Tx } from "@/core/db";
import { scopeOrg } from "@/core/db/scope";
import { itemSearchText, normalizeAlias } from "../naming";
import { getAliasNoiseWords } from "../queries/aliases";
import { brands, itemAliases, items } from "../schema";

/** Recomputes `items.search_text` (all items of the organization, or those matching `where`). */
export async function refreshSearchText(tx: Tx, ctx: { orgId: string }, where?: SQL): Promise<void> {
  const rows = await tx
    .select({ id: items.id, name: items.name, shade: items.shade, brandId: items.brandId, text: items.searchText })
    .from(items)
    .where(and(scopeOrg(items, ctx), where))
    .orderBy(asc(items.id))
    // Concurrent item edits wait, so none writes text built from the old values.
    .for("no key update");
  if (rows.length === 0) return;
  const brandRows = await tx.select({ id: brands.id, name: brands.name }).from(brands).where(scopeOrg(brands, ctx));
  const brandNames = new Map(brandRows.map((b) => [b.id, b.name]));
  const noiseWords = await getAliasNoiseWords({ db: tx, orgId: ctx.orgId });
  for (const item of rows) {
    const brandName = item.brandId ? brandNames.get(item.brandId) : null;
    const searchText = itemSearchText({ name: item.name, shade: item.shade, brandName }, noiseWords);
    if (searchText === item.text) continue;
    await tx
      .update(items)
      .set({ searchText })
      .where(and(scopeOrg(items, ctx), eq(items.id, item.id)));
  }
}

/** Recomputes the normalized aliases. One that would now equal another alias keeps its old form. */
async function refreshAliases(tx: Tx, ctx: { orgId: string }): Promise<void> {
  const rows = await tx
    .select({
      id: itemAliases.id,
      alias: itemAliases.alias,
      supplierId: itemAliases.supplierId,
      normalized: itemAliases.aliasNormalized,
    })
    .from(itemAliases)
    .where(scopeOrg(itemAliases, ctx))
    .orderBy(asc(itemAliases.createdAt), asc(itemAliases.id))
    .for("update");
  const noiseWords = await getAliasNoiseWords({ db: tx, orgId: ctx.orgId });
  const key = (supplierId: string | null, normalized: string) => `${supplierId ?? ""}|${normalized}`;
  const taken = new Set(rows.map((r) => key(r.supplierId, r.normalized)));
  for (const row of rows) {
    const normalized = normalizeAlias(row.alias, noiseWords);
    if (!normalized || taken.has(key(row.supplierId, normalized))) continue;
    await tx
      .update(itemAliases)
      .set({ aliasNormalized: normalized })
      .where(and(scopeOrg(itemAliases, ctx), eq(itemAliases.id, row.id)));
    taken.delete(key(row.supplierId, row.normalized));
    taken.add(key(row.supplierId, normalized));
  }
}

/** Rebuilds everything that depends on the noise words; run in the transaction that changes them. */
export async function reindexCatalog(tx: Tx, ctx: { orgId: string }): Promise<void> {
  await refreshSearchText(tx, ctx);
  await refreshAliases(tx, ctx);
}
