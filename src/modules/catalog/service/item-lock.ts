// Internal helper of the item and price services (not part of the public API).
import "server-only";
import { and, eq } from "drizzle-orm";
import type { Tx } from "@/core/db";
import { scopeOrg } from "@/core/db/scope";
import { AppError } from "@/core/errors";
import { items } from "../schema";

/**
 * Row-locks an item of the organization, so edits and price changes of one item are serialized. `no key update`
 * lets stock and document lines keep referencing the item meanwhile.
 */
export async function lockItem(tx: Tx, orgId: string, itemId: string) {
  const [item] = await tx
    .select()
    .from(items)
    .where(and(scopeOrg(items, { orgId }), eq(items.id, itemId)))
    .for("no key update");
  if (!item) throw new AppError("NOT_FOUND", "Item not found.");
  return item;
}
