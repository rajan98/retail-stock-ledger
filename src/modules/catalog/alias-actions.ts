"use server";
// Item aliases and item search, called as `action({ orgSlug, storeCode }, input)`.
import { revalidatePath } from "next/cache";
import { defineAction } from "@/core/actions";
import { searchItems } from "./queries/search";
import { addAlias, removeAlias } from "./service/aliases";
import { aliasRemoveSchema, aliasSchema, itemSearchSchema } from "./validators";

const refresh = (ctx: { orgSlug: string }) => revalidatePath(`/app/${ctx.orgSlug}`, "layout");

export const addAliasAction = defineAction({
  scope: "org",
  permission: "catalog.write",
  input: aliasSchema,
  handler: async (ctx, input) => {
    const { id } = await addAlias(ctx, input);
    refresh(ctx);
    return { id };
  },
});

export const removeAliasAction = defineAction({
  scope: "org",
  permission: "catalog.write",
  input: aliasRemoveSchema,
  handler: async (ctx, input) => {
    await removeAlias(ctx, input);
    refresh(ctx);
  },
});

export const searchItemsAction = defineAction({
  scope: "store",
  permission: "catalog.read",
  readOnly: true,
  input: itemSearchSchema,
  handler: (ctx, input) => searchItems(ctx, input.query, { limit: input.limit }),
});
