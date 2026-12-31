"use server";
// Customer actions, called as `action({ orgSlug }, input)`.
import { revalidatePath } from "next/cache";
import { defineAction } from "@/core/actions";
import { searchCustomers } from "./queries/customers";
import {
  createCustomer,
  quickAddCustomer,
  setCustomerActive,
  updateCustomer,
  updateWalkInCustomer,
} from "./service/customers";
import {
  customerSchema,
  customerUpdateSchema,
  partyActiveSchema,
  partySearchSchema,
  quickCustomerSchema,
  walkInUpdateSchema,
} from "./validators";

// Customer names and balances appear on store pages too.
const refresh = (ctx: { orgSlug: string }) => revalidatePath(`/app/${ctx.orgSlug}`, "layout");

export const createCustomerAction = defineAction({
  scope: "org",
  permission: "customer.write",
  input: customerSchema,
  handler: async (ctx, input) => {
    const customer = await createCustomer(ctx, input);
    refresh(ctx);
    return customer;
  },
});

export const quickAddCustomerAction = defineAction({
  scope: "org",
  permission: "customer.write",
  input: quickCustomerSchema,
  handler: async (ctx, input) => {
    const customer = await quickAddCustomer(ctx, input);
    refresh(ctx);
    return customer;
  },
});

export const updateCustomerAction = defineAction({
  scope: "org",
  permission: "customer.write",
  input: customerUpdateSchema,
  handler: async (ctx, input) => {
    const result = await updateCustomer(ctx, input);
    refresh(ctx);
    return result;
  },
});

export const updateWalkInCustomerAction = defineAction({
  scope: "org",
  permission: "customer.write",
  input: walkInUpdateSchema,
  handler: async (ctx, input) => {
    const result = await updateWalkInCustomer(ctx, input);
    refresh(ctx);
    return result;
  },
});

export const setCustomerActiveAction = defineAction({
  scope: "org",
  permission: "customer.write",
  input: partyActiveSchema,
  handler: async (ctx, input) => {
    await setCustomerActive(ctx, input);
    refresh(ctx);
  },
});

export const searchCustomersAction = defineAction({
  scope: "org",
  permission: "party.read",
  readOnly: true,
  input: partySearchSchema,
  handler: (ctx, { query }) => searchCustomers(ctx, query),
});
