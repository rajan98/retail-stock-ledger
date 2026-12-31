"use server";
// Item actions, called as `action({ orgSlug, storeCode }, input)`. Item masters are org-scoped, pricing store-scoped.
import { revalidatePath } from "next/cache";
import { defineAction } from "@/core/actions";
import {
  bulkUpdateStorePricing,
  createItem,
  removeUnitConversion,
  saveUnitConversion,
  setItemActive,
  updateItem,
  upsertStoreItem,
} from "./service/items";
import {
  bulkPricingSchema,
  itemActiveSchema,
  itemCreateSchema,
  itemUpdateSchema,
  storeItemSchema,
  unitConversionRemoveSchema,
  unitConversionSchema,
} from "./validators";

const refresh = (ctx: { orgSlug: string }) => revalidatePath(`/app/${ctx.orgSlug}`, "layout");

export const createItemAction = defineAction({
  scope: "org",
  permission: "catalog.write",
  input: itemCreateSchema,
  handler: async (ctx, input) => {
    const item = await createItem(ctx, input);
    refresh(ctx);
    return item;
  },
});

export const updateItemAction = defineAction({
  scope: "org",
  permission: "catalog.write",
  input: itemUpdateSchema,
  handler: async (ctx, input) => {
    const item = await updateItem(ctx, input);
    refresh(ctx);
    return item;
  },
});

export const setItemActiveAction = defineAction({
  scope: "org",
  permission: "catalog.write",
  input: itemActiveSchema,
  handler: async (ctx, input) => {
    await setItemActive(ctx, input);
    refresh(ctx);
  },
});

export const saveUnitConversionAction = defineAction({
  scope: "org",
  permission: "catalog.write",
  input: unitConversionSchema,
  handler: async (ctx, input) => {
    const conversion = await saveUnitConversion(ctx, input);
    refresh(ctx);
    return conversion;
  },
});

export const removeUnitConversionAction = defineAction({
  scope: "org",
  permission: "catalog.write",
  input: unitConversionRemoveSchema,
  handler: async (ctx, input) => {
    await removeUnitConversion(ctx, input);
    refresh(ctx);
  },
});

export const upsertStoreItemAction = defineAction({
  scope: "store",
  permission: "catalog.write",
  input: storeItemSchema,
  handler: async (ctx, input) => {
    await upsertStoreItem(ctx, input);
    refresh(ctx);
  },
});

export const bulkUpdateStorePricingAction = defineAction({
  scope: "store",
  permission: "catalog.write",
  input: bulkPricingSchema,
  handler: async (ctx, input) => {
    const result = await bulkUpdateStorePricing(ctx, input);
    refresh(ctx);
    return result;
  },
});
