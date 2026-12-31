import "server-only";
import { and, asc, eq, exists, or, sql } from "drizzle-orm";
import { ROLE_PERMISSIONS } from "@/core/auth/permissions";
import { resolveEntryView } from "@/core/auth/ledger-access";
import type { Db } from "@/core/db";
import { getEntitlements } from "@/core/entitlements";
import { memberships, membershipStores, organizations, stores } from "@/core/tenancy/schema";
import type { OrgRole, OrgStatus } from "@/core/tenancy/types";
import type { RequestContext, UserContext } from "./types";

const canAccessStore = (db: Db) =>
  or(
    eq(memberships.allStores, true),
    exists(
      db
        .select({ one: sql`1` })
        .from(membershipStores)
        .where(and(eq(membershipStores.membershipId, memberships.id), eq(membershipStores.storeId, stores.id))),
    ),
  );

/**
 * Loads organization, membership and (optionally) store for `userId`. Returns null when the organization or store
 * does not exist or the user may not see it, so callers answer 404 without revealing which.
 */
export async function resolveTenant(user: UserContext, orgSlug: string, storeCode: string | null) {
  const { db, userId } = user;
  const storeMatch = storeCode
    ? and(eq(stores.orgId, organizations.id), eq(stores.code, storeCode), eq(stores.isActive, true), canAccessStore(db))
    : sql`false`;

  const [row] = await db
    .select({
      orgId: organizations.id,
      orgSlug: organizations.slug,
      orgName: organizations.name,
      orgStatus: organizations.status,
      trialEndsAt: organizations.trialEndsAt,
      role: memberships.role,
      allStores: memberships.allStores,
      storeId: stores.id,
      storeCode: stores.code,
      storeName: stores.name,
      storeTimezone: stores.timezone,
    })
    .from(organizations)
    .innerJoin(
      memberships,
      and(eq(memberships.orgId, organizations.id), eq(memberships.userId, userId), eq(memberships.status, "active")),
    )
    .leftJoin(stores, storeMatch)
    .where(eq(organizations.slug, orgSlug))
    .limit(1);

  if (!row || (storeCode && !row.storeId)) return null;
  return row;
}

/** Builds the full tenant context, or null when the tenant is not accessible. */
export async function buildRequestContext(
  user: UserContext,
  orgSlug: string,
  storeCode: string | null,
): Promise<RequestContext | null> {
  const tenant = await resolveTenant(user, orgSlug, storeCode);
  if (!tenant) return null;
  const [entitlements, entryView] = await Promise.all([
    getEntitlements(user.db, tenant.orgId),
    resolveEntryView({ ...user, orgId: tenant.orgId, storeId: tenant.storeId }),
  ]);
  return {
    ...user,
    ...tenant,
    orgStatus: tenant.orgStatus as OrgStatus,
    role: tenant.role as OrgRole,
    storeTimezone: tenant.storeTimezone ?? "Asia/Kolkata",
    permissions: ROLE_PERMISSIONS[tenant.role as OrgRole],
    entitlements,
    entryView,
  };
}

export type AccessibleOrg = {
  orgId: string;
  orgSlug: string;
  orgName: string;
  role: OrgRole;
  stores: { id: string; code: string; name: string }[];
};

/** Every organization and active store the user can open, for the store switcher and `/app` redirect. */
export async function listAccessibleStores(db: Db, userId: string): Promise<AccessibleOrg[]> {
  const rows = await db
    .select({
      orgId: organizations.id,
      orgSlug: organizations.slug,
      orgName: organizations.name,
      role: memberships.role,
      storeId: stores.id,
      storeCode: stores.code,
      storeName: stores.name,
    })
    .from(memberships)
    .innerJoin(organizations, eq(organizations.id, memberships.orgId))
    .leftJoin(stores, and(eq(stores.orgId, organizations.id), eq(stores.isActive, true), canAccessStore(db)))
    .where(and(eq(memberships.userId, userId), eq(memberships.status, "active")))
    .orderBy(asc(organizations.name), asc(stores.name));

  const orgs = new Map<string, AccessibleOrg>();
  for (const row of rows) {
    let org = orgs.get(row.orgId);
    if (!org) {
      org = { orgId: row.orgId, orgSlug: row.orgSlug, orgName: row.orgName, role: row.role as OrgRole, stores: [] };
      orgs.set(row.orgId, org);
    }
    if (row.storeId) org.stores.push({ id: row.storeId, code: row.storeCode!, name: row.storeName! });
  }
  return [...orgs.values()];
}
