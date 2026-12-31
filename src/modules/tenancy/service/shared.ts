// Internal helpers of the tenancy services (not part of the public API).
import "server-only";
import { and, inArray } from "drizzle-orm";
import type { Tx } from "@/core/db";
import { scopeOrg } from "@/core/db/scope";
import { getEntitlements } from "@/core/entitlements";
import { AppError } from "@/core/errors";
import { stores } from "@/core/tenancy/schema";
import { countActiveMembers, countActiveStores } from "../queries";

export { onUniqueViolation } from "@/core/db/unique";
export { lockOrganization } from "@/core/tenancy/lock";

const LIMITS = {
  "stores.max": { count: countActiveStores, noun: "store" },
  "users.max": { count: countActiveMembers, noun: "user" },
};

/** Throws `LIMIT_REACHED` if one more active store or member would exceed the limit. Lock the org first. */
export async function assertWithinLimit(tx: Tx, orgId: string, key: keyof typeof LIMITS): Promise<void> {
  const limit = (await getEntitlements(tx, orgId))[key];
  const used = await LIMITS[key].count(tx, orgId);
  if (used >= limit) {
    const noun = `${LIMITS[key].noun}${limit === 1 ? "" : "s"}`;
    throw new AppError("LIMIT_REACHED", `Your plan allows ${limit} active ${noun}.`, {
      details: { key, limit, used },
    });
  }
}

/** Throws `NOT_FOUND` unless every id is a store of the organization. */
export async function assertStoresInOrg(tx: Tx, orgId: string, storeIds: string[]): Promise<void> {
  if (storeIds.length === 0) return;
  const rows = await tx
    .select({ id: stores.id })
    .from(stores)
    .where(and(scopeOrg(stores, { orgId }), inArray(stores.id, storeIds)));
  if (rows.length !== new Set(storeIds).size) throw new AppError("NOT_FOUND", "Store not found.");
}
