// Read models of the tenancy module. Every tenant query is scoped to `actor.orgId`.
import "server-only";
import { and, asc, count, desc, eq, ilike, inArray, max, or, type SQL } from "drizzle-orm";
import { auditLogs } from "@/core/audit/schema";
import { users } from "@/core/auth/schema";
import type { Db, Tx } from "@/core/db";
import { containsPattern } from "@/core/db/like";
import { scopeOrg } from "@/core/db/scope";
import { getEntitlements } from "@/core/entitlements";
import { AppError } from "@/core/errors";
import { getSetting, SETTING_KEYS, SETTINGS } from "@/core/settings";
import { settings } from "@/core/settings/schema";
import { memberships, membershipStores, organizations, stores } from "@/core/tenancy/schema";
import { ORG_ROLES, type OrgStatus } from "@/core/tenancy/types";
import {
  assertCan,
  assertSuperAdmin,
  mayManageOwners,
  passwordSetDenial,
  type PlatformActor,
  type TenancyActor,
} from "./access";
import type {
  MemberListItem,
  Organization,
  OrganizationDetail,
  OrganizationListItem,
  SettingFormItem,
  Store,
  StoreRef,
} from "./types";

/** Active stores, counted against `stores.max`. */
export async function countActiveStores(db: Db | Tx, orgId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(stores)
    .where(and(scopeOrg(stores, { orgId }), eq(stores.isActive, true)));
  return row?.n ?? 0;
}

/** Active memberships, counted against `users.max`. */
export async function countActiveMembers(db: Db | Tx, orgId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(memberships)
    .where(and(scopeOrg(memberships, { orgId }), eq(memberships.status, "active")));
  return row?.n ?? 0;
}

/** Organization profile with entitlements and usage. */
export async function getOrganization(actor: TenancyActor): Promise<OrganizationDetail> {
  assertCan(actor, "org.settings.manage", "org.users.manage", "org.stores.manage");
  const [row] = await actor.db.select().from(organizations).where(eq(organizations.id, actor.orgId));
  if (!row) throw new AppError("NOT_FOUND", "Organization not found.");
  const [entitlements, activeStores, activeUsers] = await Promise.all([
    getEntitlements(actor.db, actor.orgId),
    countActiveStores(actor.db, actor.orgId),
    countActiveMembers(actor.db, actor.orgId),
  ]);
  const organization: Organization = {
    id: row.id,
    name: row.name,
    slug: row.slug,
    legalName: row.legalName,
    gstin: row.gstin,
    phone: row.phone,
    email: row.email,
    address: row.address,
    status: row.status,
    trialEndsAt: row.trialEndsAt,
    notes: actor.platformRole === "super_admin" ? row.notes : null,
    createdAt: row.createdAt,
  };
  return { organization, entitlements, usage: { activeStores, activeUsers } };
}

/** Every store of the organization, inactive ones included. */
export async function listStores(actor: TenancyActor): Promise<Store[]> {
  assertCan(actor, "org.stores.manage", "org.users.manage", "org.settings.manage");
  return actor.db.select().from(stores).where(scopeOrg(stores, actor)).orderBy(asc(stores.name));
}

/** One store of the organization, else `NOT_FOUND`. */
export async function getStore(actor: TenancyActor, storeId: string): Promise<Store> {
  assertCan(actor, "org.stores.manage", "org.settings.manage");
  const [row] = await actor.db
    .select()
    .from(stores)
    .where(and(scopeOrg(stores, actor), eq(stores.id, storeId)));
  if (!row) throw new AppError("NOT_FOUND", "Store not found.");
  return row;
}

/** Members of the organization with their stores and what the actor may do to each. */
export async function listMembers(actor: TenancyActor): Promise<MemberListItem[]> {
  assertCan(actor, "org.users.manage");
  const rows = await actor.db
    .select({
      membershipId: memberships.id,
      userId: users.id,
      name: users.name,
      email: users.email,
      role: memberships.role,
      status: memberships.status,
      allStores: memberships.allStores,
      userStatus: users.status,
      platformRole: users.platformRole,
      lastLoginAt: users.lastLoginAt,
    })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(scopeOrg(memberships, actor))
    .orderBy(asc(users.name), asc(users.email));
  if (rows.length === 0) return [];

  const assigned = await actor.db
    .select({ membershipId: membershipStores.membershipId, id: stores.id, code: stores.code, name: stores.name })
    .from(membershipStores)
    .innerJoin(stores, eq(stores.id, membershipStores.storeId))
    .where(
      and(
        scopeOrg(stores, actor),
        inArray(
          membershipStores.membershipId,
          rows.map((r) => r.membershipId),
        ),
      ),
    )
    .orderBy(asc(stores.name));
  // Across organizations on purpose: only the resulting `canSetPassword` flag leaves this function.
  const allMemberships = await actor.db
    .select({ userId: memberships.userId, orgId: memberships.orgId, role: memberships.role })
    .from(memberships)
    .where(
      inArray(
        memberships.userId,
        rows.map((r) => r.userId),
      ),
    );

  const storesOf = new Map<string, StoreRef[]>();
  for (const { membershipId, ...store } of assigned) {
    storesOf.set(membershipId, [...(storesOf.get(membershipId) ?? []), store]);
  }

  return rows
    .map((row): MemberListItem => ({
      membershipId: row.membershipId,
      userId: row.userId,
      name: row.name,
      email: row.email,
      role: row.role,
      status: row.status,
      allStores: row.allStores,
      stores: row.allStores ? [] : (storesOf.get(row.membershipId) ?? []),
      userDisabled: row.userStatus === "disabled",
      lastLoginAt: row.lastLoginAt,
      isSelf: row.userId === actor.userId,
      canManage: row.role !== "owner" || mayManageOwners(actor),
      canSetPassword:
        passwordSetDenial(actor, {
          userId: row.userId,
          platformRole: row.platformRole,
          memberships: allMemberships.filter((m) => m.userId === row.userId),
        }) === null,
    }))
    .sort((a, b) => ORG_ROLES.indexOf(a.role) - ORG_ROLES.indexOf(b.role));
}

/** Settings editable at organization level (`storeId` null) or for one store, with effective and own values. */
export async function getSettingsForm(actor: TenancyActor, storeId: string | null): Promise<SettingFormItem[]> {
  assertCan(actor, "org.settings.manage");
  if (storeId) await getStore(actor, storeId);
  const keys = SETTING_KEYS.filter((k) => (storeId ? SETTINGS[k].scope === "store" : SETTINGS[k].inherit));
  const own = await actor.db
    .select({ key: settings.key, value: settings.value, storeId: settings.storeId })
    .from(settings)
    .where(scopeOrg(settings, actor));
  const target = { db: actor.db, orgId: actor.orgId, storeId };
  return Promise.all(
    keys.map(async (key) => ({
      key,
      label: SETTINGS[key].label,
      scope: SETTINGS[key].scope,
      value: await getSetting(target, key),
      ownValue: own.find((row) => row.key === key && row.storeId === storeId)?.value ?? null,
      defaultValue: SETTINGS[key].default,
    })),
  );
}

export type OrganizationListParams = {
  search?: string;
  status?: OrgStatus;
  /** 1-based. */
  page?: number;
  pageSize?: number;
  sort?: "name" | "createdAt";
  dir?: "asc" | "desc";
};

/** Platform console list with usage against limits. Super admin only. */
export async function listOrganizations(
  user: PlatformActor,
  params: OrganizationListParams = {},
): Promise<{ rows: OrganizationListItem[]; total: number }> {
  assertSuperAdmin(user);
  const pageSize = Math.min(Math.max(params.pageSize ?? 20, 1), 100);
  const page = Math.max(params.page ?? 1, 1);
  const search = params.search?.trim();
  const pattern = search ? containsPattern(search) : null;
  const filters: (SQL | undefined)[] = [
    params.status ? eq(organizations.status, params.status) : undefined,
    pattern
      ? or(
          ilike(organizations.name, pattern),
          ilike(organizations.slug, pattern),
          ilike(organizations.legalName, pattern),
        )
      : undefined,
  ];
  const where = and(...filters);
  const column = params.sort === "createdAt" ? organizations.createdAt : organizations.name;
  const order = params.dir === "desc" ? desc(column) : asc(column);

  const [totalRow] = await user.db.select({ n: count() }).from(organizations).where(where);
  const total = totalRow?.n ?? 0;
  const orgs = await user.db
    .select({
      id: organizations.id,
      name: organizations.name,
      slug: organizations.slug,
      status: organizations.status,
      trialEndsAt: organizations.trialEndsAt,
      createdAt: organizations.createdAt,
    })
    .from(organizations)
    .where(where)
    .orderBy(order, asc(organizations.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  if (orgs.length === 0) return { rows: [], total };

  const ids = orgs.map((o) => o.id);
  const [storeCounts, userCounts, activity, limits] = await Promise.all([
    user.db
      .select({ orgId: stores.orgId, n: count() })
      .from(stores)
      .where(and(inArray(stores.orgId, ids), eq(stores.isActive, true)))
      .groupBy(stores.orgId),
    user.db
      .select({ orgId: memberships.orgId, n: count() })
      .from(memberships)
      .where(and(inArray(memberships.orgId, ids), eq(memberships.status, "active")))
      .groupBy(memberships.orgId),
    user.db
      .select({ orgId: auditLogs.orgId, at: max(auditLogs.createdAt) })
      .from(auditLogs)
      .where(inArray(auditLogs.orgId, ids))
      .groupBy(auditLogs.orgId),
    Promise.all(ids.map((id) => getEntitlements(user.db, id))),
  ]);

  return {
    total,
    rows: orgs.map((org, i) => ({
      ...org,
      storesUsed: storeCounts.find((c) => c.orgId === org.id)?.n ?? 0,
      storesMax: limits[i]!["stores.max"],
      usersUsed: userCounts.find((c) => c.orgId === org.id)?.n ?? 0,
      usersMax: limits[i]!["users.max"],
      lastActivityAt: activity.find((a) => a.orgId === org.id)?.at ?? null,
    })),
  };
}
