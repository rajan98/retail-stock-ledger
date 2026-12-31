"use server";
// Supplier actions, called as `action({ orgSlug }, input)`.
import { revalidatePath } from "next/cache";
import { defineAction } from "@/core/actions";
import { searchSuppliers } from "./queries/suppliers";
import { createSupplier, quickAddSupplier, setSupplierActive, updateSupplier } from "./service/suppliers";
import {
  partyActiveSchema,
  partySearchSchema,
  quickSupplierSchema,
  supplierSchema,
  supplierUpdateSchema,
} from "./validators";

// Supplier names and balances appear on store pages too.
const refresh = (ctx: { orgSlug: string }) => revalidatePath(`/app/${ctx.orgSlug}`, "layout");

export const createSupplierAction = defineAction({
  scope: "org",
  permission: "supplier.write",
  input: supplierSchema,
  handler: async (ctx, input) => {
    const supplier = await createSupplier(ctx, input);
    refresh(ctx);
    return supplier;
  },
});

export const quickAddSupplierAction = defineAction({
  scope: "org",
  permission: "supplier.write",
  input: quickSupplierSchema,
  handler: async (ctx, input) => {
    const supplier = await quickAddSupplier(ctx, input);
    refresh(ctx);
    return supplier;
  },
});

export const updateSupplierAction = defineAction({
  scope: "org",
  permission: "supplier.write",
  input: supplierUpdateSchema,
  handler: async (ctx, input) => {
    const result = await updateSupplier(ctx, input);
    refresh(ctx);
    return result;
  },
});

export const setSupplierActiveAction = defineAction({
  scope: "org",
  permission: "supplier.write",
  input: partyActiveSchema,
  handler: async (ctx, input) => {
    await setSupplierActive(ctx, input);
    refresh(ctx);
  },
});

export const searchSuppliersAction = defineAction({
  scope: "org",
  permission: "party.read",
  readOnly: true,
  input: partySearchSchema,
  handler: (ctx, { query }) => searchSuppliers(ctx, query),
});
