import "server-only";
import type { RequestContext } from "@/core/context";

/** "Aliases" tab of the item page: the supplier and search names of one item. */
export async function ItemAliasesPanel({ context, itemId }: { context: RequestContext; itemId: string }) {
  void [context, itemId];
  return null;
}
