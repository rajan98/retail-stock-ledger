"use server";
// Stock lookups, called as `action({ orgSlug, storeCode }, input)`.
import { defineAction } from "@/core/actions";
import { itemSearchSchema } from "@/modules/catalog/validators";
import { searchItemsWithStock } from "./queries/search-with-stock";

export const searchItemsWithStockAction = defineAction({
  scope: "store",
  permission: "stock.read",
  readOnly: true,
  input: itemSearchSchema,
  handler: (ctx, input) => searchItemsWithStock(ctx, input.query, { limit: input.limit }),
});
