// Item search for pickers with the current store's stock on hand (spec 07 `searchItemsWithStock`).
import "server-only";
import type { RequestContext } from "@/core/context";
import { searchItems } from "@/modules/catalog";
import type { ItemSearchResult } from "@/modules/catalog/types";
import { getStockOnHand } from "./balances";

/** `searchItems` with `onHand` set for tracked items (0 when the item never moved in this store). */
export async function searchItemsWithStock(
  ctx: RequestContext,
  query: string,
  options: Parameters<typeof searchItems>[2] = {},
): Promise<ItemSearchResult[]> {
  const results = await searchItems(ctx, query, options);
  const balances = await getStockOnHand(
    ctx,
    results.map((item) => item.id),
  );
  return results.map((item) => ({
    ...item,
    onHand: item.trackStock ? (balances.get(item.id)?.qtyOnHand ?? "0") : null,
  }));
}
