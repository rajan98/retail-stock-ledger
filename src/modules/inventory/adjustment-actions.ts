"use server";
// Stock adjustment and opening stock actions, called as `action({ orgSlug, storeCode }, input)`.
import { revalidatePath } from "next/cache";
import { defineAction } from "@/core/actions";
import type { RequestContext } from "@/core/context";
import { withTransaction } from "@/core/db";
import { AppError } from "@/core/errors";
import { listItemUnitOptions } from "./queries/adjustments";
import {
  cancelAdjustment,
  createAdjustment,
  deleteAdjustment,
  postAdjustment,
  updateAdjustment,
} from "./service/adjustments";
import {
  adjustmentCancelSchema,
  adjustmentDeleteSchema,
  adjustmentPostSchema,
  adjustmentSchema,
  itemUnitsSchema,
  type AdjustmentInput,
} from "./validators";

const refresh = (ctx: { orgSlug: string }) => revalidatePath(`/app/${ctx.orgSlug}`, "layout");

function save(ctx: RequestContext, input: AdjustmentInput) {
  if (!input.id) return createAdjustment(ctx, input);
  if (!input.version) throw new AppError("CONFLICT", "Reload the document and try again.");
  return updateAdjustment(ctx, { ...input, id: input.id, version: input.version });
}

export const saveAdjustmentAction = defineAction({
  scope: "store",
  permission: "stock.adjust",
  input: adjustmentSchema,
  handler: async (ctx, input) => {
    const saved = await save(ctx, input);
    refresh(ctx);
    return saved;
  },
});

/** Saves and posts opening stock in one transaction, so a failure leaves nothing behind. */
export const postOpeningStockAction = defineAction({
  scope: "store",
  permission: "stock.adjust",
  input: adjustmentSchema,
  handler: async (ctx, input) => {
    if (input.reason !== "opening") throw new AppError("VALIDATION", "This screen posts opening stock only.");
    const posted = await withTransaction(ctx, async (tx) => {
      const inTransaction = { ...ctx, db: tx };
      return postAdjustment(inTransaction, await save(inTransaction, input));
    });
    refresh(ctx);
    return posted;
  },
});

export const postAdjustmentAction = defineAction({
  scope: "store",
  permission: "stock.adjust",
  input: adjustmentPostSchema,
  handler: async (ctx, input) => {
    const posted = await postAdjustment(ctx, input);
    refresh(ctx);
    return posted;
  },
});

export const cancelAdjustmentAction = defineAction({
  scope: "store",
  permission: "stock.adjust",
  input: adjustmentCancelSchema,
  handler: async (ctx, input) => {
    await cancelAdjustment(ctx, input);
    refresh(ctx);
  },
});

export const deleteAdjustmentAction = defineAction({
  scope: "store",
  permission: "stock.adjust",
  input: adjustmentDeleteSchema,
  // No revalidation: it would re-render the deleted document's page before the client leaves it.
  handler: (ctx, input) => deleteAdjustment(ctx, input),
});

export const getItemUnitOptionsAction = defineAction({
  scope: "org",
  permission: "catalog.read",
  readOnly: true,
  input: itemUnitsSchema,
  handler: async (ctx, { itemId }) => {
    const found = (await listItemUnitOptions(ctx, [itemId])).get(itemId.toLowerCase());
    if (!found) throw new AppError("NOT_FOUND", "Item not found.");
    return found.units;
  },
});
