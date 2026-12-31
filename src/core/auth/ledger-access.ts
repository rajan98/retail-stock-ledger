import "server-only";
import type { Db } from "@/core/db";
import type { EntryView } from "./types";

/**
 * The entry view of the request. Owner PIN unlocks (P01-T06) replace this; until then everyone sees only
 * `authorized` entries.
 */
export async function resolveEntryView(context: {
  db: Db;
  userId: string;
  sessionId: string;
  orgId: string;
  storeId: string | null;
}): Promise<EntryView> {
  void context;
  return "authorized";
}
