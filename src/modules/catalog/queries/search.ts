import "server-only";
import type { Db, Tx } from "@/core/db";

/** Item ids matching a free-text query, best match first. */
export async function findItemIds(
  ctx: { db: Db | Tx; orgId: string },
  query: string,
  limit: number,
): Promise<string[]> {
  void [ctx, query, limit];
  throw new Error("Not implemented");
}
