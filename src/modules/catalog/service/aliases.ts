import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { recordAudit, type AuditActor } from "@/core/audit/record";
import type { RequestContext } from "@/core/context";
import { withTransaction, type Db, type Tx } from "@/core/db";
// Suppliers belong to the later parties module: read their table from the schema barrel.
import { suppliers } from "@/core/db/schema";
import { scopeOrg } from "@/core/db/scope";
import { AppError } from "@/core/errors";
import { normalizeAlias } from "../naming";
import { findAliasMatches, getAliasNoiseWords } from "../queries/aliases";
import { describeItems, searchItems } from "../queries/search";
import { itemAliases, items } from "../schema";
import type { AliasSource, ItemSearchResult } from "../types";

/** A request context, or `{ ...ctx, db: tx }` to join the caller's transaction. */
type AliasContext = AuditActor & { db: Db | Tx; orgId: string };

export type AliasInput = {
  itemId: string;
  alias: string;
  /** The supplier who uses this name; omit for a name of the whole organization. */
  supplierId?: string | null;
  source?: AliasSource;
};

/**
 * `match`: the item of an exact alias (or else of the only item with exactly this name), otherwise null.
 * `candidates`: best first, including `match`; more than one item when the text is ambiguous, or fuzzy
 * suggestions when there is no match.
 */
export type AliasResolution = { match: ItemSearchResult | null; candidates: ItemSearchResult[] };

/**
 * Adds a supplier or search name to an item. A repeat on the same item is an error for `manual` and returns the
 * existing alias otherwise (purchase and import learn names); a name of another item is always a conflict.
 */
export async function addAlias(ctx: AliasContext, input: AliasInput): Promise<{ id: string; created: boolean }> {
  const alias = input.alias.trim().replace(/\s+/g, " ");
  const supplierId = input.supplierId ?? null;
  const source = input.source ?? "manual";

  return withTransaction(ctx, async (tx) => {
    const [item] = await tx
      .select({ name: items.name })
      .from(items)
      .where(and(scopeOrg(items, ctx), eq(items.id, input.itemId)));
    if (!item) throw new AppError("NOT_FOUND", "Item not found.");
    if (supplierId) {
      const [supplier] = await tx
        .select({ id: suppliers.id })
        .from(suppliers)
        .where(and(scopeOrg(suppliers, ctx), eq(suppliers.id, supplierId)));
      if (!supplier) throw new AppError("NOT_FOUND", "Supplier not found.");
    }

    const aliasNormalized = normalizeAlias(alias, await getAliasNoiseWords({ db: tx, orgId: ctx.orgId }));
    if (!aliasNormalized) {
      throw new AppError("VALIDATION", "Enter a name with letters or numbers, not only ignored words.");
    }

    const values = { itemId: input.itemId, supplierId, alias, aliasNormalized, source };
    // "Do nothing" keeps the caller's transaction usable when the name is taken.
    const [created] = await tx
      .insert(itemAliases)
      .values({ orgId: ctx.orgId, createdBy: ctx.userId, ...values })
      .onConflictDoNothing()
      .returning({ id: itemAliases.id });

    if (!created) {
      const [existing] = await tx
        .select({ id: itemAliases.id, itemId: itemAliases.itemId, itemName: items.name })
        .from(itemAliases)
        .innerJoin(items, and(eq(items.id, itemAliases.itemId), scopeOrg(items, ctx)))
        .where(
          and(
            scopeOrg(itemAliases, ctx),
            supplierId ? eq(itemAliases.supplierId, supplierId) : isNull(itemAliases.supplierId),
            eq(itemAliases.aliasNormalized, aliasNormalized),
          ),
        );
      if (existing?.itemId === input.itemId) {
        if (source !== "manual") return { id: existing.id, created: false };
        throw new AppError("CONFLICT", `This item already has the alias "${alias}" (or the same spelling).`);
      }
      throw new AppError(
        "CONFLICT",
        existing ? `"${alias}" is already an alias of "${existing.itemName}".` : `"${alias}" is already in use.`,
      );
    }

    await recordAudit(tx, ctx, {
      action: "item_alias.create",
      entityType: "item_alias",
      entityId: created.id,
      summary: `Added alias "${alias}" to item "${item.name}"`,
      after: values,
    });
    return { id: created.id, created: true };
  });
}

/** Removes one alias of an item. */
export async function removeAlias(ctx: AliasContext, input: { itemId: string; id: string }): Promise<void> {
  await withTransaction(ctx, async (tx) => {
    const [removed] = await tx
      .delete(itemAliases)
      .where(and(scopeOrg(itemAliases, ctx), eq(itemAliases.itemId, input.itemId), eq(itemAliases.id, input.id)))
      .returning();
    if (!removed) throw new AppError("NOT_FOUND", "Alias not found.");

    await recordAudit(tx, ctx, {
      action: "item_alias.delete",
      entityType: "item_alias",
      entityId: removed.id,
      summary: `Removed alias "${removed.alias}"`,
      before: {
        itemId: removed.itemId,
        supplierId: removed.supplierId,
        alias: removed.alias,
        source: removed.source,
      },
    });
  });
}

/**
 * Finds the active item a supplier or import text means (spec modules/catalog §7): an alias of that supplier first,
 * then global, then other suppliers, newest first.
 */
export async function resolveItemByAlias(
  ctx: RequestContext,
  text: string,
  options: { supplierId?: string | null } = {},
): Promise<AliasResolution> {
  const normalized = normalizeAlias(text, await getAliasNoiseWords(ctx));
  if (!normalized) return { match: null, candidates: [] };

  const aliasHits = await findAliasMatches(ctx, normalized, options.supplierId);
  if (aliasHits.length > 0) {
    const candidates = await describeItems(ctx, aliasHits);
    return { match: candidates[0] ?? null, candidates };
  }

  const sameName = await ctx.db
    .select({ id: items.id })
    .from(items)
    .where(and(scopeOrg(items, ctx), eq(items.isActive, true), eq(items.searchText, normalized)))
    .orderBy(items.name, items.id)
    .limit(5);
  if (sameName.length > 0) {
    const candidates = await describeItems(
      ctx,
      sameName.map(({ id }) => ({ id, alias: null })),
    );
    return { match: candidates.length === 1 ? candidates[0]! : null, candidates };
  }

  return { match: null, candidates: await searchItems(ctx, text, { supplierId: options.supplierId, limit: 5 }) };
}
