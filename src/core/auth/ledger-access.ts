// Server-side policy of restricted views (spec 11 §2). A grant is re-validated against live data on every request.
import "server-only";
import { and, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { authAccounts, ledgerUnlocks, ownerPins, users } from "@/core/auth/schema";
import type { Db, Tx } from "@/core/db";
import { orgEntitlements } from "@/core/entitlements/schema";
import { memberships } from "@/core/tenancy/schema";
import type { EntryView, UnlockedView } from "./types";

/** The exact scope a grant is bound to. `storeId` null is the organization overview, never a wildcard. */
export type LedgerScope = {
  db: Db | Tx;
  userId: string;
  sessionId: string;
  orgId: string;
  storeId: string | null;
};

export type LiveGrant = { id: string; view: UnlockedView; secondsLeft: number };

/**
 * The usable "views" grant of this scope, or null. One query: the grant must be unexpired and unrevoked, the
 * entitlement on, the user an active owner, and the grant newer than the last change of the entitlement,
 * membership, PIN and password rows, so changing any of them revokes it.
 */
export async function findLiveGrant(scope: LedgerScope): Promise<LiveGrant | null> {
  const [grant] = await scope.db
    .select({
      id: ledgerUnlocks.id,
      view: ledgerUnlocks.view,
      secondsLeft: sql<number>`ceil(extract(epoch from (${ledgerUnlocks.expiresAt} - now())))::int`,
    })
    .from(ledgerUnlocks)
    .innerJoin(users, and(eq(users.id, ledgerUnlocks.userId), eq(users.status, "active")))
    .innerJoin(
      orgEntitlements,
      and(
        eq(orgEntitlements.orgId, ledgerUnlocks.orgId),
        eq(orgEntitlements.key, "ledger.internal"),
        eq(orgEntitlements.boolValue, true),
        lt(orgEntitlements.updatedAt, ledgerUnlocks.createdAt),
      ),
    )
    .innerJoin(
      memberships,
      and(
        eq(memberships.orgId, ledgerUnlocks.orgId),
        eq(memberships.userId, ledgerUnlocks.userId),
        eq(memberships.role, "owner"),
        eq(memberships.status, "active"),
        lt(memberships.updatedAt, ledgerUnlocks.createdAt),
      ),
    )
    .innerJoin(
      ownerPins,
      and(
        eq(ownerPins.orgId, ledgerUnlocks.orgId),
        eq(ownerPins.userId, ledgerUnlocks.userId),
        lt(ownerPins.updatedAt, ledgerUnlocks.createdAt),
      ),
    )
    .innerJoin(
      authAccounts,
      and(
        eq(authAccounts.userId, ledgerUnlocks.userId),
        eq(authAccounts.providerId, "credential"),
        lt(authAccounts.updatedAt, ledgerUnlocks.createdAt),
      ),
    )
    .where(
      and(
        eq(ledgerUnlocks.sessionId, scope.sessionId),
        eq(ledgerUnlocks.userId, scope.userId),
        eq(ledgerUnlocks.orgId, scope.orgId),
        scope.storeId ? eq(ledgerUnlocks.storeId, scope.storeId) : isNull(ledgerUnlocks.storeId),
        eq(ledgerUnlocks.purpose, "views"),
        isNull(ledgerUnlocks.revokedAt),
        gt(ledgerUnlocks.expiresAt, sql`now()`),
      ),
    )
    .limit(1);
  return grant ?? null;
}

/** The entry view of the request: the live grant's view, otherwise `authorized`. */
export async function resolveEntryView(scope: LedgerScope): Promise<EntryView> {
  return (await findLiveGrant(scope))?.view ?? "authorized";
}
