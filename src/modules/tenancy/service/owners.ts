// The one place of the rule "an organization keeps an active owner whose account is not disabled" (spec 05 §3).
import "server-only";
import { and, asc, eq, inArray, ne, type SQL } from "drizzle-orm";
import { users } from "@/core/auth/schema";
import type { Tx } from "@/core/db";
import { AppError } from "@/core/errors";
import { memberships, organizations } from "@/core/tenancy/schema";

const activeOwner = and(eq(memberships.role, "owner"), eq(memberships.status, "active"));

/** Which of `orgIds` have no active owner besides the excluded memberships. */
async function withoutAnotherOwner(tx: Tx, orgIds: string[], others: SQL): Promise<string[]> {
  const covered = await tx
    .select({ orgId: memberships.orgId })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(inArray(memberships.orgId, orgIds), others, activeOwner, eq(users.status, "active")));
  return orgIds.filter((orgId) => !covered.some((c) => c.orgId === orgId));
}

/** Throws unless the organization keeps an owner without this membership. Lock the organization first. */
export async function assertAnotherOwner(tx: Tx, orgId: string, membershipId: string): Promise<void> {
  const orphaned = await withoutAnotherOwner(tx, [orgId], ne(memberships.id, membershipId));
  if (orphaned.length > 0) throw new AppError("INVALID_STATE", "The organization needs at least one active owner.");
}

/** Throws if disabling this account would leave an organization without an owner. Locks the organizations it owns. */
export async function assertAccountNotOnlyOwner(tx: Tx, userId: string): Promise<void> {
  const owned = await tx
    .select({ orgId: memberships.orgId })
    .from(memberships)
    .where(and(eq(memberships.userId, userId), activeOwner));
  if (owned.length === 0) return;
  // The same organization locks as the member services, so two owners cannot be removed at once.
  const orgs = await tx
    .select({ id: organizations.id, name: organizations.name })
    .from(organizations)
    .where(
      inArray(
        organizations.id,
        owned.map((o) => o.orgId),
      ),
    )
    .orderBy(asc(organizations.id))
    .for("update");
  const orphaned = await withoutAnotherOwner(
    tx,
    orgs.map((o) => o.id),
    ne(memberships.userId, userId),
  );
  if (orphaned.length > 0) {
    const names = orgs
      .filter((org) => orphaned.includes(org.id))
      .map((org) => org.name)
      .join(", ");
    throw new AppError("INVALID_STATE", `This is the only active owner of ${names}. Add another owner first.`);
  }
}
