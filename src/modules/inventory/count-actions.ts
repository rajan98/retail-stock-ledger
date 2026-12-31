"use server";
// Stock count actions, called as `action({ orgSlug, storeCode }, input)`. Cashiers may only save entries.
import { revalidatePath } from "next/cache";
import { defineAction } from "@/core/actions";
import { cancelCount, createCount, deleteCount, postCount, saveCountEntries } from "./service/counts";
import {
  countCancelSchema,
  countCreateSchema,
  countDeleteSchema,
  countEntriesSchema,
  countPostSchema,
} from "./validators";

const refresh = (ctx: { orgSlug: string }) => revalidatePath(`/app/${ctx.orgSlug}`, "layout");

export const createCountAction = defineAction({
  scope: "store",
  permission: "stock.adjust",
  input: countCreateSchema,
  handler: async (ctx, input) => {
    const count = await createCount(ctx, input);
    refresh(ctx);
    return count;
  },
});

export const saveCountEntriesAction = defineAction({
  scope: "store",
  permission: "stock.count",
  input: countEntriesSchema,
  handler: async (ctx, input) => {
    const result = await saveCountEntries(ctx, input);
    refresh(ctx);
    return result;
  },
});

export const postCountAction = defineAction({
  scope: "store",
  permission: "stock.adjust",
  input: countPostSchema,
  handler: async (ctx, input) => {
    const result = await postCount(ctx, input);
    refresh(ctx);
    return result;
  },
});

export const cancelCountAction = defineAction({
  scope: "store",
  permission: "stock.adjust",
  input: countCancelSchema,
  handler: async (ctx, input) => {
    await cancelCount(ctx, input);
    refresh(ctx);
  },
});

export const deleteCountAction = defineAction({
  scope: "store",
  permission: "stock.adjust",
  input: countDeleteSchema,
  handler: async (ctx, input) => {
    await deleteCount(ctx, input);
    refresh(ctx);
  },
});
