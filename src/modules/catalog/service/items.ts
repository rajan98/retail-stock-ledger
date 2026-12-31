// Item master and store items (spec modules/catalog). Item masters are org-level; pricing is per store.
import "server-only";
import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { recordAudit } from "@/core/audit";
import { requirePermission } from "@/core/auth/require-permission";
import type { RequestContext } from "@/core/context";
import { withTransaction, type Tx } from "@/core/db";
import { scopeOrg } from "@/core/db/scope";
import { onUniqueViolation } from "@/core/db/unique";
import { AppError } from "@/core/errors";
import { D } from "@/core/money";
import { getSetting } from "@/core/settings";
import { lockOrganization } from "@/core/tenancy/lock";
import { itemSearchText } from "../naming";
import { getAliasNoiseWords } from "../queries/aliases";
import { getStoreItem } from "../queries/prices";
import { brands, categories, itemGroups, items, itemUnitConversions, storeItems, units } from "../schema";
import { DEFAULT_GST_RATE } from "../types";
import type {
  BulkPricingInput,
  ItemCreateInput,
  ItemUpdateInput,
  StoreItemInput,
  UnitConversionInput,
} from "../validators";
import { lockItem } from "./item-lock";
import { recordPriceChange } from "./prices";

type ItemFields = ItemCreateInput;
type ItemRow = typeof items.$inferSelect;

const skuTaken = (sku: string | null) => ({ rsl_uq_items_org_sku: `The SKU "${sku}" is already used.` });

function requireStore(ctx: RequestContext): string {
  if (!ctx.storeId) throw new AppError("INTERNAL", "This operation needs a store context");
  return ctx.storeId;
}

/** A system unit or one of the organization's units. */
async function loadUnit(tx: Tx, orgId: string, unitId: string) {
  const [unit] = await tx
    .select()
    .from(units)
    .where(and(eq(units.id, unitId), or(isNull(units.orgId), eq(units.orgId, orgId))));
  if (!unit) throw new AppError("NOT_FOUND", "Unit not found.");
  return unit;
}

/** A referenced master must belong to the organization, and be active unless the item already uses it. */
function assertUsable(row: { isActive: boolean } | undefined, noun: string, unchanged: boolean) {
  if (!row) throw new AppError("NOT_FOUND", `${noun} not found.`);
  if (!row.isActive && !unchanged) throw new AppError("VALIDATION", `This ${noun.toLowerCase()} is inactive.`);
}

/** Checks every referenced id and returns the brand name and the category's default GST rate. */
async function checkReferences(tx: Tx, ctx: RequestContext, input: ItemFields, current?: ItemRow) {
  let brandName: string | null = null;
  let categoryGstRate: string | null = null;
  if (input.brandId) {
    const [brand] = await tx
      .select()
      .from(brands)
      .where(and(scopeOrg(brands, ctx), eq(brands.id, input.brandId)));
    assertUsable(brand, "Brand", input.brandId === current?.brandId);
    brandName = brand!.name;
  }
  if (input.categoryId) {
    const [category] = await tx
      .select()
      .from(categories)
      .where(and(scopeOrg(categories, ctx), eq(categories.id, input.categoryId)));
    assertUsable(category, "Category", input.categoryId === current?.categoryId);
    categoryGstRate = category!.defaultGstRate;
  }
  if (input.itemGroupId) {
    const [group] = await tx
      .select()
      .from(itemGroups)
      .where(and(scopeOrg(itemGroups, ctx), eq(itemGroups.id, input.itemGroupId)));
    assertUsable(group, "Item group", input.itemGroupId === current?.itemGroupId);
  }
  assertUsable(await loadUnit(tx, ctx.orgId, input.baseUnitId), "Unit", input.baseUnitId === current?.baseUnitId);
  if (input.packUnitId) {
    assertUsable(await loadUnit(tx, ctx.orgId, input.packUnitId), "Unit", input.packUnitId === current?.packUnitId);
  }
  return { brandName, categoryGstRate };
}

/** The stored columns of the form fields, except SKU and MRP. */
async function itemValues(tx: Tx, ctx: RequestContext, input: ItemFields, current?: ItemRow) {
  const { brandName, categoryGstRate } = await checkReferences(tx, ctx, input, current);
  const noiseWords = await getAliasNoiseWords({ db: tx, orgId: ctx.orgId });
  return {
    name: input.name,
    brandId: input.brandId,
    categoryId: input.categoryId,
    itemGroupId: input.itemGroupId,
    shade: input.shade,
    packSize: input.packSize,
    packUnitId: input.packUnitId,
    baseUnitId: input.baseUnitId,
    hsnCode: input.hsnCode,
    gstRate: input.gstRate ?? categoryGstRate ?? DEFAULT_GST_RATE,
    trackStock: input.trackStock,
    description: input.description,
    searchText: itemSearchText({ name: input.name, shade: input.shade, brandName }, noiseWords),
  };
}

/** Next `ITM-000001` number of the organization. The organization row must be locked. */
async function nextSku(tx: Tx, orgId: string): Promise<string> {
  const [row] = await tx
    .select({ max: sql<string | null>`max(substring(${items.sku} from 5)::bigint)` })
    .from(items)
    .where(and(scopeOrg(items, { orgId }), sql`${items.sku} ~ '^ITM-[0-9]{1,15}$'`));
  return `ITM-${D(row?.max ?? "0")
    .plus(1)
    .toFixed()
    .padStart(6, "0")}`;
}

/** Creates an item; a blank SKU is generated (`ITM-000001`, per organization). */
export async function createItem(ctx: RequestContext, input: ItemCreateInput) {
  requirePermission(ctx, "catalog.write");
  return onUniqueViolation(skuTaken(input.sku), () =>
    withTransaction(ctx, async (tx) => {
      await lockOrganization(tx, ctx.orgId);
      const values = await itemValues(tx, ctx, input);
      const sku = input.sku ?? (await nextSku(tx, ctx.orgId));
      const [item] = await tx
        .insert(items)
        .values({ ...values, sku, orgId: ctx.orgId, createdBy: ctx.userId, updatedBy: ctx.userId })
        .returning({ id: items.id });
      const itemId = item!.id;
      if (input.mrp !== null) {
        await recordPriceChange(tx, ctx, { itemId, priceType: "mrp", newValue: input.mrp, source: "manual" });
      }
      await recordAudit(tx, ctx, {
        action: "item.create",
        entityType: "item",
        entityId: itemId,
        summary: `Created item ${input.name} (${sku})`,
        after: { ...values, sku, mrp: input.mrp },
      });
      return { itemId, sku };
    }),
  );
}

/**
 * Updates an item. `version` must be the one that was edited, else `CONFLICT`. A blank SKU keeps the current one;
 * the base unit cannot change once stock has moved.
 */
export async function updateItem(ctx: RequestContext, input: ItemUpdateInput) {
  requirePermission(ctx, "catalog.write");
  return onUniqueViolation(skuTaken(input.sku), () =>
    withTransaction(ctx, async (tx) => {
      const before = await lockItem(tx, ctx.orgId, input.id);
      if (before.version !== input.version) {
        throw new AppError("CONFLICT", "This item was changed by someone else. Reload the page and try again.");
      }
      if (input.baseUnitId !== before.baseUnitId) {
        if (before.baseUnitLocked) {
          throw new AppError(
            "INVALID_STATE",
            "The unit cannot change after stock has moved. Create a new item instead.",
          );
        }
        const [conversion] = await tx
          .select({ id: itemUnitConversions.id })
          .from(itemUnitConversions)
          .where(eq(itemUnitConversions.itemId, before.id))
          .limit(1);
        if (conversion) {
          throw new AppError("VALIDATION", "Remove the unit conversions before changing the base unit.");
        }
      }
      const values = await itemValues(tx, ctx, input, before);
      const sku = input.sku ?? before.sku;
      await recordPriceChange(tx, ctx, { itemId: before.id, priceType: "mrp", newValue: input.mrp, source: "manual" });
      // One edit is one version step, even when the MRP changed too (the row is locked).
      const version = before.version + 1;
      await tx
        .update(items)
        .set({ ...values, sku, version, updatedBy: ctx.userId })
        .where(and(scopeOrg(items, ctx), eq(items.id, before.id)));
      const after = { ...values, sku, mrp: input.mrp };
      await recordAudit(tx, ctx, {
        action: "item.update",
        entityType: "item",
        entityId: before.id,
        summary: `Updated item ${input.name} (${sku})`,
        before: Object.fromEntries(Object.keys(after).map((key) => [key, before[key as keyof ItemRow]])),
        after,
      });
      return { version };
    }),
  );
}

/** Deactivates or reactivates an item. Items are never deleted. */
export async function setItemActive(ctx: RequestContext, input: { id: string; isActive: boolean }): Promise<void> {
  requirePermission(ctx, "catalog.write");
  await withTransaction(ctx, async (tx) => {
    const item = await lockItem(tx, ctx.orgId, input.id);
    if (item.isActive === input.isActive) return;
    await tx
      .update(items)
      .set({ isActive: input.isActive, version: item.version + 1, updatedBy: ctx.userId })
      .where(and(scopeOrg(items, ctx), eq(items.id, item.id)));
    await recordAudit(tx, ctx, {
      action: input.isActive ? "item.activate" : "item.deactivate",
      entityType: "item",
      entityId: item.id,
      summary: `${input.isActive ? "Activated" : "Deactivated"} item ${item.name} (${item.sku})`,
      before: { isActive: item.isActive },
      after: { isActive: input.isActive },
    });
  });
}

/** Hides an item from sales and search. */
export const deactivateItem = (ctx: RequestContext, itemId: string) =>
  setItemActive(ctx, { id: itemId, isActive: false });

/** Makes a deactivated item available again. */
export const activateItem = (ctx: RequestContext, itemId: string) => setItemActive(ctx, { id: itemId, isActive: true });

/**
 * Adds a unit conversion or updates the one of the same unit. An item has at most one default purchase and one
 * default sale unit.
 */
export async function saveUnitConversion(ctx: RequestContext, input: UnitConversionInput) {
  requirePermission(ctx, "catalog.write");
  return withTransaction(ctx, async (tx) => {
    const item = await lockItem(tx, ctx.orgId, input.itemId);
    const unit = await loadUnit(tx, ctx.orgId, input.unitId);
    const existing = await tx.select().from(itemUnitConversions).where(eq(itemUnitConversions.itemId, item.id));
    const before = existing.find((c) => c.unitId === unit.id);
    assertUsable(unit, "Unit", Boolean(before));
    if (unit.id === item.baseUnitId) {
      throw new AppError("VALIDATION", "Choose a unit other than the base unit.");
    }
    if (!D(input.factorToBase).gt(0)) throw new AppError("VALIDATION", "The factor must be more than 0.");

    const { itemId, unitId, factorToBase, isPurchaseDefault, isSaleDefault } = input;
    if (isPurchaseDefault) {
      await tx
        .update(itemUnitConversions)
        .set({ isPurchaseDefault: false })
        .where(eq(itemUnitConversions.itemId, item.id));
    }
    if (isSaleDefault) {
      await tx.update(itemUnitConversions).set({ isSaleDefault: false }).where(eq(itemUnitConversions.itemId, item.id));
    }
    const [row] = await tx
      .insert(itemUnitConversions)
      .values({ itemId, unitId, factorToBase, isPurchaseDefault, isSaleDefault })
      .onConflictDoUpdate({
        target: [itemUnitConversions.itemId, itemUnitConversions.unitId],
        set: { factorToBase, isPurchaseDefault, isSaleDefault },
      })
      .returning({ id: itemUnitConversions.id });
    await recordAudit(tx, ctx, {
      action: "item.unit_conversion.save",
      entityType: "item",
      entityId: item.id,
      summary: `Set 1 ${unit.code} = ${D(factorToBase).toFixed()} base units for ${item.name} (${item.sku})`,
      before,
      after: { unitId, factorToBase, isPurchaseDefault, isSaleDefault },
    });
    return { id: row!.id };
  });
}

/** Removes a unit conversion. Document lines keep their own copy of the factor. */
export async function removeUnitConversion(ctx: RequestContext, input: { itemId: string; id: string }) {
  requirePermission(ctx, "catalog.write");
  await withTransaction(ctx, async (tx) => {
    const item = await lockItem(tx, ctx.orgId, input.itemId);
    const [removed] = await tx
      .delete(itemUnitConversions)
      .where(and(eq(itemUnitConversions.itemId, item.id), eq(itemUnitConversions.id, input.id)))
      .returning();
    if (!removed) throw new AppError("NOT_FOUND", "Unit conversion not found.");
    await recordAudit(tx, ctx, {
      action: "item.unit_conversion.remove",
      entityType: "item",
      entityId: item.id,
      summary: `Removed a unit conversion of ${item.name} (${item.sku})`,
      before: removed,
    });
  });
}

/** Saves the current store's pricing and stock settings of an item. A new selling price is recorded in history. */
export async function upsertStoreItem(ctx: RequestContext, input: StoreItemInput): Promise<void> {
  requirePermission(ctx, "catalog.write");
  const storeId = requireStore(ctx);
  await withTransaction(ctx, async (tx) => {
    const item = await lockItem(tx, ctx.orgId, input.itemId);
    const before = await getStoreItem({ ...ctx, db: tx }, item.id);
    const { itemId, version, sellingPrice, ...fields } = input;
    if ((before?.version ?? 0) !== version) {
      throw new AppError("CONFLICT", "This pricing was changed by someone else. Reload the page and try again.");
    }
    await tx
      .insert(storeItems)
      .values({ ...fields, orgId: ctx.orgId, storeId, itemId, createdBy: ctx.userId, updatedBy: ctx.userId })
      .onConflictDoUpdate({
        target: [storeItems.storeId, storeItems.itemId],
        set: { ...fields, version: sql`${storeItems.version} + 1`, updatedBy: ctx.userId },
      });
    await recordPriceChange(tx, ctx, { itemId, priceType: "selling", newValue: sellingPrice, source: "manual" });
    await recordAudit(tx, ctx, {
      action: "store_item.update",
      entityType: "store_item",
      entityId: itemId,
      summary: `Updated store pricing of ${item.name} (${item.sku})`,
      before: before
        ? Object.fromEntries(
            Object.keys({ sellingPrice, ...fields }).map((key) => [key, before[key as keyof typeof before]]),
          )
        : undefined,
      after: { sellingPrice, ...fields },
    });
  });
}

const sameDecimal = (a: string | null, b: string | null) => (a === null || b === null ? a === b : D(a).eq(D(b)));

/** Updates selling prices and reorder levels of many items in the current store; unchanged rows are skipped. */
export async function bulkUpdateStorePricing(ctx: RequestContext, input: BulkPricingInput) {
  requirePermission(ctx, "catalog.write");
  const storeId = requireStore(ctx);
  // Locked in id order, so two bulk updates cannot deadlock.
  const rows = [...input.rows].sort((a, b) => a.itemId.localeCompare(b.itemId));
  const itemIds = rows.map((r) => r.itemId);
  if (new Set(itemIds).size !== itemIds.length) throw new AppError("VALIDATION", "Each item can appear once.");

  return withTransaction(ctx, async (tx) => {
    const found = await tx
      .select({ id: items.id })
      .from(items)
      .where(and(scopeOrg(items, ctx), inArray(items.id, itemIds)));
    if (found.length !== itemIds.length) throw new AppError("NOT_FOUND", "Item not found.");

    type Pricing = { sellingPrice: string | null; reorderLevel: string | null };
    const changes: { itemId: string; before: Pricing; after: Pricing }[] = [];
    for (const { itemId, version, sellingPrice, reorderLevel } of rows) {
      const item = await lockItem(tx, ctx.orgId, itemId);
      const current = await getStoreItem({ ...ctx, db: tx }, itemId);
      const before = {
        sellingPrice: current?.sellingPrice ?? null,
        reorderLevel: current?.reorderLevel ?? null,
      };
      const reorderChanged = !sameDecimal(before.reorderLevel, reorderLevel);
      if (!reorderChanged && sameDecimal(before.sellingPrice, sellingPrice)) continue;
      if ((current?.version ?? 0) !== version) {
        throw new AppError(
          "CONFLICT",
          `The pricing of ${item.name} was changed by someone else. Discard your changes, reload and try again.`,
        );
      }
      await recordPriceChange(tx, ctx, { itemId, priceType: "selling", newValue: sellingPrice, source: "manual" });
      if (reorderChanged) {
        await tx
          .insert(storeItems)
          .values({
            orgId: ctx.orgId,
            storeId,
            itemId,
            reorderLevel,
            priceIncludesTax: await getSetting(
              { db: tx, orgId: ctx.orgId, storeId },
              "sales.default_price_includes_tax",
            ),
            createdBy: ctx.userId,
            updatedBy: ctx.userId,
          })
          .onConflictDoUpdate({
            target: [storeItems.storeId, storeItems.itemId],
            set: { reorderLevel, version: sql`${storeItems.version} + 1`, updatedBy: ctx.userId },
          });
      }
      changes.push({ itemId, before, after: { sellingPrice, reorderLevel } });
    }
    if (changes.length > 0) {
      await recordAudit(tx, ctx, {
        action: "store_item.bulk_update",
        entityType: "store_item",
        summary: `Updated store pricing of ${changes.length} items`,
        before: changes.map(({ itemId, before }) => ({ itemId, ...before })),
        after: changes.map(({ itemId, after }) => ({ itemId, ...after })),
      });
    }
    return { updated: changes.length };
  });
}

/**
 * Freezes the base unit of items that have stock movements; called by the stock ledger inside its transaction.
 * The item version is unchanged, so open edit forms stay valid.
 */
export async function lockBaseUnits(tx: Tx, ctx: { orgId: string }, itemIds: string[]): Promise<void> {
  if (itemIds.length === 0) return;
  await tx
    .update(items)
    .set({ baseUnitLocked: true })
    .where(and(scopeOrg(items, ctx), inArray(items.id, itemIds), eq(items.baseUnitLocked, false)));
}
