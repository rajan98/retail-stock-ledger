// Internal helpers of the tenancy services (not part of the public API).
import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import type { Tx } from "@/core/db";
import { scopeOrg } from "@/core/db/scope";
import { getEntitlements } from "@/core/entitlements";
import { AppError } from "@/core/errors";
import { organizations, stores } from "@/core/tenancy/schema";
import { countActiveMembers, countActiveStores } from "../queries";

/** Locks the organization row, so limit and owner checks are serialized per organization. */
export async function lockOrganization(tx: Tx, orgId: string) {
  const [org] = await tx.select().from(organizations).where(eq(organizations.id, orgId)).for("update");
  if (!org) throw new AppError("NOT_FOUND", "Organization not found.");
  return org;
}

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

/** Maps a unique-constraint violation (a race past the pre-check) to `CONFLICT`. */
export async function onUniqueViolation<T>(messages: Record<string, string>, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    for (let e: unknown = error; typeof e === "object" && e !== null; e = (e as { cause?: unknown }).cause) {
      const { code, constraint_name: constraint } = e as { code?: string; constraint_name?: string };
      if (code === "23505" && constraint && messages[constraint]) {
        throw new AppError("CONFLICT", messages[constraint], { cause: error });
      }
    }
    throw error;
  }
}
