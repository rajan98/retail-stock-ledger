// Brands, categories, item groups and units (spec modules/catalog §2). Records are deactivated, never deleted.
import "server-only";
import { and, asc, eq, isNull, or } from "drizzle-orm";
import type { z } from "zod";
import { recordAudit } from "@/core/audit";
import { requirePermission } from "@/core/auth/require-permission";
import type { RequestContext } from "@/core/context";
import { withTransaction, type Tx } from "@/core/db";
import { scopeOrg } from "@/core/db/scope";
import { onUniqueViolation } from "@/core/db/unique";
import { AppError } from "@/core/errors";
import { getSetting } from "@/core/settings";
import { lockOrganization } from "@/core/tenancy/lock";
import { MAX_CATEGORY_DEPTH, parentProblem } from "../category-tree";
import { itemSearchText } from "../naming";
import { brands, categories, itemGroups, items, units } from "../schema";
import type { UnitOption } from "../types";
import type {
  brandSchema,
  brandUpdateSchema,
  categorySchema,
  categoryUpdateSchema,
  itemGroupSchema,
  itemGroupUpdateSchema,
  unitSchema,
  unitUpdateSchema,
} from "../validators";

export type BrandInput = z.output<typeof brandSchema>;
export type BrandUpdateInput = z.output<typeof brandUpdateSchema>;
export type CategoryInput = z.output<typeof categorySchema>;
export type CategoryUpdateInput = z.output<typeof categoryUpdateSchema>;
export type ItemGroupInput = z.output<typeof itemGroupSchema>;
export type ItemGroupUpdateInput = z.output<typeof itemGroupUpdateSchema>;
export type UnitInput = z.output<typeof unitSchema>;
export type UnitUpdateInput = z.output<typeof unitUpdateSchema>;

const BRAND_TAKEN = { rsl_uq_brands_org_name: "A brand with this name already exists." };
const CATEGORY_TAKEN = { rsl_uq_categories_org_parent_name: "A category with this name already exists here." };
const GROUP_TAKEN = { rsl_uq_item_groups_org_name: "An item group with this name already exists." };
const UNIT_TAKEN = { rsl_uq_units_org_code: "A unit with this code already exists." };

type Entity = "brand" | "category" | "item_group" | "unit";

async function auditCreate(
  tx: Tx,
  ctx: RequestContext,
  entity: Entity,
  id: string,
  label: string,
  after: object,
): Promise<void> {
  await recordAudit(tx, ctx, {
    action: `${entity}.create`,
    entityType: entity,
    entityId: id,
    summary: `Created ${entity.replace("_", " ")} ${label}`,
    after,
  });
}

/** `<entity>.activate` or `.deactivate` when the status changed, otherwise `.update`. */
async function auditUpdate<T extends { isActive: boolean }>(
  tx: Tx,
  ctx: RequestContext,
  entity: Entity,
  id: string,
  label: string,
  before: T,
  after: T,
): Promise<void> {
  const verb = before.isActive === after.isActive ? "update" : after.isActive ? "activate" : "deactivate";
  const past = { update: "Updated", activate: "Activated", deactivate: "Deactivated" }[verb];
  await recordAudit(tx, ctx, {
    action: `${entity}.${verb}`,
    entityType: entity,
    entityId: id,
    summary: `${past} ${entity.replace("_", " ")} ${label}`,
    before: Object.fromEntries(Object.keys(after).map((key) => [key, before[key as keyof T]])),
    after,
  });
}

// ── Brands ───────────────────────────────────────────────────────────────────

/** Adds a brand; names are unique per organization, ignoring case. */
export async function createBrand(ctx: RequestContext, input: BrandInput): Promise<{ id: string }> {
  requirePermission(ctx, "catalog.write");
  return onUniqueViolation(BRAND_TAKEN, () =>
    withTransaction(ctx, async (tx) => {
      const values = { name: input.name };
      const [row] = await tx
        .insert(brands)
        .values({ ...values, orgId: ctx.orgId, createdBy: ctx.userId, updatedBy: ctx.userId })
        .returning({ id: brands.id });
      await auditCreate(tx, ctx, "brand", row!.id, input.name, values);
      return { id: row!.id };
    }),
  );
}

/** The brand name is part of the items' fuzzy search text, so a rename rewrites it. */
async function refreshBrandSearchText(tx: Tx, ctx: RequestContext, brandId: string, brandName: string) {
  const rows = await tx
    .select({ id: items.id, name: items.name, shade: items.shade })
    .from(items)
    .where(and(scopeOrg(items, ctx), eq(items.brandId, brandId)));
  if (rows.length === 0) return;
  const noiseWords = await getSetting({ db: tx, orgId: ctx.orgId, storeId: null }, "catalog.alias_noise_words");
  for (const item of rows) {
    await tx
      .update(items)
      .set({ searchText: itemSearchText({ name: item.name, shade: item.shade, brandName }, noiseWords) })
      .where(and(scopeOrg(items, ctx), eq(items.id, item.id)));
  }
}

/** Renames, activates or deactivates a brand. */
export async function updateBrand(ctx: RequestContext, input: BrandUpdateInput): Promise<void> {
  requirePermission(ctx, "catalog.write");
  await onUniqueViolation(BRAND_TAKEN, () =>
    withTransaction(ctx, async (tx) => {
      const where = and(scopeOrg(brands, ctx), eq(brands.id, input.id));
      const [before] = await tx.select().from(brands).where(where).for("update");
      if (!before) throw new AppError("NOT_FOUND", "Brand not found.");
      const values = { name: input.name, isActive: input.isActive };
      await tx
        .update(brands)
        .set({ ...values, updatedBy: ctx.userId })
        .where(where);
      if (before.name !== input.name) await refreshBrandSearchText(tx, ctx, input.id, input.name);
      await auditUpdate(tx, ctx, "brand", input.id, input.name, before, values);
    }),
  );
}

// ── Categories ───────────────────────────────────────────────────────────────

/** Throws unless `parentId` is a category of the organization that keeps the tree valid. */
async function assertValidParent(tx: Tx, ctx: RequestContext, categoryId: string | null, parentId: string) {
  const nodes = await tx
    .select({ id: categories.id, parentId: categories.parentId })
    .from(categories)
    .where(scopeOrg(categories, ctx));
  if (!nodes.some((node) => node.id === parentId)) throw new AppError("NOT_FOUND", "Parent category not found.");
  const problem = parentProblem(nodes, categoryId, parentId);
  if (problem === "cycle") {
    throw new AppError("VALIDATION", "A category cannot be placed under itself or its own sub-categories.");
  }
  if (problem === "depth") {
    throw new AppError("VALIDATION", `Categories can be at most ${MAX_CATEGORY_DEPTH} levels deep.`);
  }
}

const categoryValues = (input: CategoryInput) => ({
  name: input.name,
  parentId: input.parentId,
  sortOrder: input.sortOrder,
  defaultGstRate: input.defaultGstRate,
});

/** Adds a category, optionally under a parent category of the organization. */
export async function createCategory(ctx: RequestContext, input: CategoryInput): Promise<{ id: string }> {
  requirePermission(ctx, "catalog.write");
  return onUniqueViolation(CATEGORY_TAKEN, () =>
    withTransaction(ctx, async (tx) => {
      // Serializes tree changes, so concurrent moves cannot form a cycle or exceed the depth.
      await lockOrganization(tx, ctx.orgId);
      if (input.parentId) await assertValidParent(tx, ctx, null, input.parentId);
      const values = categoryValues(input);
      const [row] = await tx
        .insert(categories)
        .values({ ...values, orgId: ctx.orgId, createdBy: ctx.userId, updatedBy: ctx.userId })
        .returning({ id: categories.id });
      await auditCreate(tx, ctx, "category", row!.id, input.name, values);
      return { id: row!.id };
    }),
  );
}

/** Edits, moves, activates or deactivates a category. Items keep their GST rate when the default changes. */
export async function updateCategory(ctx: RequestContext, input: CategoryUpdateInput): Promise<void> {
  requirePermission(ctx, "catalog.write");
  await onUniqueViolation(CATEGORY_TAKEN, () =>
    withTransaction(ctx, async (tx) => {
      await lockOrganization(tx, ctx.orgId);
      const where = and(scopeOrg(categories, ctx), eq(categories.id, input.id));
      const [before] = await tx.select().from(categories).where(where);
      if (!before) throw new AppError("NOT_FOUND", "Category not found.");
      if (input.parentId && input.parentId !== before.parentId) {
        await assertValidParent(tx, ctx, input.id, input.parentId);
      }
      const values = { ...categoryValues(input), isActive: input.isActive };
      await tx
        .update(categories)
        .set({ ...values, updatedBy: ctx.userId })
        .where(where);
      await auditUpdate(tx, ctx, "category", input.id, input.name, before, values);
    }),
  );
}

// ── Item groups ──────────────────────────────────────────────────────────────

/** Brand and category ids from the client must belong to the organization. */
async function assertGroupRefs(tx: Tx, ctx: RequestContext, input: ItemGroupInput) {
  if (input.brandId) {
    const [brand] = await tx
      .select({ id: brands.id })
      .from(brands)
      .where(and(scopeOrg(brands, ctx), eq(brands.id, input.brandId)));
    if (!brand) throw new AppError("NOT_FOUND", "Brand not found.");
  }
  if (input.categoryId) {
    const [category] = await tx
      .select({ id: categories.id })
      .from(categories)
      .where(and(scopeOrg(categories, ctx), eq(categories.id, input.categoryId)));
    if (!category) throw new AppError("NOT_FOUND", "Category not found.");
  }
}

const groupValues = (input: ItemGroupInput) => ({
  name: input.name,
  brandId: input.brandId,
  categoryId: input.categoryId,
});

/** Adds an item group (product family). */
export async function createItemGroup(ctx: RequestContext, input: ItemGroupInput): Promise<{ id: string }> {
  requirePermission(ctx, "catalog.write");
  return onUniqueViolation(GROUP_TAKEN, () =>
    withTransaction(ctx, async (tx) => {
      await assertGroupRefs(tx, ctx, input);
      const values = groupValues(input);
      const [row] = await tx
        .insert(itemGroups)
        .values({ ...values, orgId: ctx.orgId, createdBy: ctx.userId, updatedBy: ctx.userId })
        .returning({ id: itemGroups.id });
      await auditCreate(tx, ctx, "item_group", row!.id, input.name, values);
      return { id: row!.id };
    }),
  );
}

/** Edits, activates or deactivates an item group. */
export async function updateItemGroup(ctx: RequestContext, input: ItemGroupUpdateInput): Promise<void> {
  requirePermission(ctx, "catalog.write");
  await onUniqueViolation(GROUP_TAKEN, () =>
    withTransaction(ctx, async (tx) => {
      const where = and(scopeOrg(itemGroups, ctx), eq(itemGroups.id, input.id));
      const [before] = await tx.select().from(itemGroups).where(where).for("update");
      if (!before) throw new AppError("NOT_FOUND", "Item group not found.");
      await assertGroupRefs(tx, ctx, input);
      const values = { ...groupValues(input), isActive: input.isActive };
      await tx
        .update(itemGroups)
        .set({ ...values, updatedBy: ctx.userId })
        .where(where);
      await auditUpdate(tx, ctx, "item_group", input.id, input.name, before, values);
    }),
  );
}

// ── Units ────────────────────────────────────────────────────────────────────

/** System units and the organization's own, including inactive ones (for the units screen). */
export async function listUnitsForManagement(
  ctx: Pick<RequestContext, "db" | "orgId">,
): Promise<(UnitOption & { isActive: boolean })[]> {
  const rows = await ctx.db
    .select()
    .from(units)
    .where(or(isNull(units.orgId), eq(units.orgId, ctx.orgId)))
    .orderBy(asc(units.code));
  return rows.map((u) => ({
    id: u.id,
    code: u.code,
    name: u.name,
    allowsDecimal: u.allowsDecimal,
    isSystem: u.orgId === null,
    isActive: u.isActive,
  }));
}

/** An organization unit may not reuse a system code. */
async function assertNotSystemCode(tx: Tx, code: string) {
  const [system] = await tx
    .select({ id: units.id })
    .from(units)
    .where(and(isNull(units.orgId), eq(units.code, code)));
  if (system) throw new AppError("CONFLICT", `"${code}" is already a standard unit.`);
}

const unitValues = (input: UnitInput) => ({
  code: input.code,
  name: input.name,
  allowsDecimal: input.allowsDecimal,
});

/** Adds a unit of the organization. */
export async function createUnit(ctx: RequestContext, input: UnitInput): Promise<{ id: string }> {
  requirePermission(ctx, "catalog.write");
  return onUniqueViolation(UNIT_TAKEN, () =>
    withTransaction(ctx, async (tx) => {
      await assertNotSystemCode(tx, input.code);
      const values = unitValues(input);
      const [row] = await tx
        .insert(units)
        .values({ ...values, orgId: ctx.orgId, createdBy: ctx.userId, updatedBy: ctx.userId })
        .returning({ id: units.id });
      await auditCreate(tx, ctx, "unit", row!.id, input.code, values);
      return { id: row!.id };
    }),
  );
}

/** Edits, activates or deactivates an organization unit. System units are read-only. */
export async function updateUnit(ctx: RequestContext, input: UnitUpdateInput): Promise<void> {
  requirePermission(ctx, "catalog.write");
  await onUniqueViolation(UNIT_TAKEN, () =>
    withTransaction(ctx, async (tx) => {
      const [before] = await tx
        .select()
        .from(units)
        .where(and(eq(units.id, input.id), or(isNull(units.orgId), eq(units.orgId, ctx.orgId))))
        .for("update");
      if (!before) throw new AppError("NOT_FOUND", "Unit not found.");
      if (before.orgId === null) throw new AppError("FORBIDDEN", "Standard units cannot be changed.");
      await assertNotSystemCode(tx, input.code);
      const values = { ...unitValues(input), isActive: input.isActive };
      await tx
        .update(units)
        .set({ ...values, updatedBy: ctx.userId })
        .where(and(scopeOrg(units, { orgId: ctx.orgId }), eq(units.id, input.id)));
      await auditUpdate(tx, ctx, "unit", input.id, input.code, before, values);
    }),
  );
}
