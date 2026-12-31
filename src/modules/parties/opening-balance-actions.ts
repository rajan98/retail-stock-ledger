"use server";
// Opening balance actions, called as `action({ orgSlug, storeCode }, input)`.
import { revalidatePath } from "next/cache";
import { defineAction } from "@/core/actions";
import { cancelOpeningBalance, saveAndPostOpeningBalances } from "./service/opening-balances";
import { openingBalanceCancelSchema, openingBalancesSchema } from "./validators";

const refresh = (ctx: { orgSlug: string }) => revalidatePath(`/app/${ctx.orgSlug}`, "layout");

export const saveOpeningBalancesAction = defineAction({
  scope: "store",
  permission: "org.settings.manage",
  input: openingBalancesSchema,
  handler: async (ctx, { rows }) => {
    const posted = await saveAndPostOpeningBalances(ctx, rows);
    refresh(ctx);
    return posted;
  },
});

export const cancelOpeningBalanceAction = defineAction({
  scope: "store",
  permission: "org.settings.manage",
  input: openingBalanceCancelSchema,
  handler: async (ctx, input) => {
    await cancelOpeningBalance(ctx, input);
    refresh(ctx);
  },
});
