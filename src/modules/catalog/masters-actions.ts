"use server";
// Master data actions, called as `action({ orgSlug }, input)`.
import { revalidatePath } from "next/cache";
import { defineAction } from "@/core/actions";
import {
  createBrand,
  createCategory,
  createItemGroup,
  createUnit,
  updateBrand,
  updateCategory,
  updateItemGroup,
  updateUnit,
} from "./service/masters";
import {
  brandSchema,
  brandUpdateSchema,
  categorySchema,
  categoryUpdateSchema,
  itemGroupSchema,
  itemGroupUpdateSchema,
  unitSchema,
  unitUpdateSchema,
} from "./validators";

// Masters appear on item screens too, so the whole organization layout refreshes.
const refresh = (ctx: { orgSlug: string }) => revalidatePath(`/app/${ctx.orgSlug}`, "layout");

export const createBrandAction = defineAction({
  scope: "org",
  permission: "catalog.write",
  input: brandSchema,
  handler: async (ctx, input) => {
    const brand = await createBrand(ctx, input);
    refresh(ctx);
    return brand;
  },
});

export const updateBrandAction = defineAction({
  scope: "org",
  permission: "catalog.write",
  input: brandUpdateSchema,
  handler: async (ctx, input) => {
    await updateBrand(ctx, input);
    refresh(ctx);
  },
});

export const createCategoryAction = defineAction({
  scope: "org",
  permission: "catalog.write",
  input: categorySchema,
  handler: async (ctx, input) => {
    const category = await createCategory(ctx, input);
    refresh(ctx);
    return category;
  },
});

export const updateCategoryAction = defineAction({
  scope: "org",
  permission: "catalog.write",
  input: categoryUpdateSchema,
  handler: async (ctx, input) => {
    await updateCategory(ctx, input);
    refresh(ctx);
  },
});

export const createItemGroupAction = defineAction({
  scope: "org",
  permission: "catalog.write",
  input: itemGroupSchema,
  handler: async (ctx, input) => {
    const group = await createItemGroup(ctx, input);
    refresh(ctx);
    return group;
  },
});

export const updateItemGroupAction = defineAction({
  scope: "org",
  permission: "catalog.write",
  input: itemGroupUpdateSchema,
  handler: async (ctx, input) => {
    await updateItemGroup(ctx, input);
    refresh(ctx);
  },
});

export const createUnitAction = defineAction({
  scope: "org",
  permission: "catalog.write",
  input: unitSchema,
  handler: async (ctx, input) => {
    const unit = await createUnit(ctx, input);
    refresh(ctx);
    return unit;
  },
});

export const updateUnitAction = defineAction({
  scope: "org",
  permission: "catalog.write",
  input: unitUpdateSchema,
  handler: async (ctx, input) => {
    await updateUnit(ctx, input);
    refresh(ctx);
  },
});
