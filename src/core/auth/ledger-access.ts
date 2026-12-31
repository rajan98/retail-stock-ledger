// Server-side policy of restricted views (spec 11 §2). A grant is re-validated against live data on every request.
import "server-only";
import { and, eq, gt, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import { recordAudit } from "@/core/audit";
import { authAccounts, ledgerUnlocks, ownerPins, users } from "@/core/auth/schema";
import { withTransaction, type Db, type EntryVisibility, type Tx } from "@/core/db";
import { orgEntitlements } from "@/core/entitlements/schema";
import { AppError } from "@/core/errors";
import { memberships } from "@/core/tenancy/schema";
import type { EntryView, UnlockedView } from "./types";

/** The exact scope a grant is bound to. `storeId` null is the organization overview, never a wildcard. */
export type LedgerScope = {
  db: Db | Tx;
  userId: string;
  sessionId: string;
  orgId: string;
  storeId: string | null;
  requestId?: string;
  ip?: string;
  userAgent?: string | null;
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

/**
 * Revokes the session's grant for any other scope of the organization (another store or the overview) once a
 * store is requested. Requests without a store (overview, settings) revoke nothing.
 */
async function revokeOnStoreSwitch(scope: LedgerScope, storeId: string): Promise<void> {
  const stale = await scope.db
    .select({ id: ledgerUnlocks.id })
    .from(ledgerUnlocks)
    .where(
      and(
        eq(ledgerUnlocks.sessionId, scope.sessionId),
        eq(ledgerUnlocks.userId, scope.userId),
        eq(ledgerUnlocks.orgId, scope.orgId),
        or(isNull(ledgerUnlocks.storeId), ne(ledgerUnlocks.storeId, storeId)),
        isNull(ledgerUnlocks.revokedAt),
        gt(ledgerUnlocks.expiresAt, sql`now()`),
      ),
    );
  if (stale.length === 0) return;
  await withTransaction(scope, async (tx) => {
    const revoked = await tx
      .update(ledgerUnlocks)
      .set({ revokedAt: sql`now()` })
      .where(
        and(
          inArray(
            ledgerUnlocks.id,
            stale.map((grant) => grant.id),
          ),
          isNull(ledgerUnlocks.revokedAt),
        ),
      )
      .returning({ id: ledgerUnlocks.id });
    // A parallel request of the same page load may have revoked it first.
    for (const grant of revoked) {
      await recordAudit(tx, scope, {
        action: "ledger.lock",
        entityType: "ledger_unlock",
        entityId: grant.id,
        summary: "Restricted views locked: another store was opened",
      });
    }
  });
}

/** The entry view of the request: the live grant's view, otherwise `authorized`. Switching store locks. */
export async function resolveEntryView(scope: LedgerScope): Promise<EntryView> {
  const grant = await findLiveGrant(scope);
  if (grant) return grant.view;
  if (scope.storeId) await revokeOnStoreSwitch(scope, scope.storeId);
  return "authorized";
}

/**
 * Rechecks, inside the posting or cancelling transaction, that an internal document may still be written: the grant
 * resolved when the request started may have been revoked meanwhile (spec 11 §2.4).
 */
export async function requireLedgerAccess(
  tx: Tx,
  ctx: Omit<LedgerScope, "db">,
  entryVisibility: EntryVisibility,
): Promise<void> {
  if (entryVisibility !== "internal") return;
  const grant = await findLiveGrant({ ...ctx, db: tx });
  if (grant?.view !== "internal") {
    throw new AppError("FORBIDDEN", "The restricted view has been locked. Unlock it again to continue.");
  }
}
