// Read models of the platform console. Every query is super admin only.
import "server-only";
import { and, asc, count, desc, eq, ilike, inArray, or, type SQL } from "drizzle-orm";
import { auditLogs } from "@/core/audit/schema";
import { ownerPins, users } from "@/core/auth/schema";
import type { UserStatus } from "@/core/auth/types";
import { scopeEntryVisibility, scopeOrg } from "@/core/db/scope";
import { memberships, organizations } from "@/core/tenancy/schema";
import { assertSuperAdmin, type PlatformActor, type TenancyActor } from "@/modules/tenancy";
import { PLATFORM_PAGE_SIZE, type AuditListItem, type OrgStatusCounts, type PlatformUserListItem } from "./types";

const likePattern = (search: string) => `%${search.replace(/[\\%_]/g, "\\$&")}%`;

const offsetOf = (page = 1) => (Math.max(page, 1) - 1) * PLATFORM_PAGE_SIZE;

/** Organizations per status, for the console landing page. */
export async function getOrgStatusCounts(user: PlatformActor): Promise<OrgStatusCounts> {
  assertSuperAdmin(user);
  const rows = await user.db
    .select({ status: organizations.status, n: count() })
    .from(organizations)
    .groupBy(organizations.status);
  const result: OrgStatusCounts = { trial: 0, active: 0, suspended: 0 };
  for (const row of rows) result[row.status] = row.n;
  return result;
}

/** Id and name of every organization, for filter lists. */
export async function listOrgOptions(user: PlatformActor): Promise<{ id: string; name: string }[]> {
  assertSuperAdmin(user);
  return user.db
    .select({ id: organizations.id, name: organizations.name })
    .from(organizations)
    .orderBy(asc(organizations.name), asc(organizations.id));
}

/** All accounts with their number of active organization memberships. */
export async function listPlatformUsers(
  user: PlatformActor,
  params: { search?: string; status?: UserStatus; page?: number } = {},
): Promise<{ rows: PlatformUserListItem[]; total: number }> {
  assertSuperAdmin(user);
  const search = params.search?.trim();
  const where = and(
    params.status ? eq(users.status, params.status) : undefined,
    search ? or(ilike(users.name, likePattern(search)), ilike(users.email, likePattern(search))) : undefined,
  );
  const [totalRow] = await user.db.select({ n: count() }).from(users).where(where);
  const rows = await user.db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      platformRole: users.platformRole,
      status: users.status,
      lastLoginAt: users.lastLoginAt,
    })
    .from(users)
    .where(where)
    .orderBy(asc(users.name), asc(users.id))
    .limit(PLATFORM_PAGE_SIZE)
    .offset(offsetOf(params.page));

  const orgCounts = rows.length
    ? await user.db
        .select({ userId: memberships.userId, n: count() })
        .from(memberships)
        .where(
          and(
            eq(memberships.status, "active"),
            inArray(
              memberships.userId,
              rows.map((r) => r.id),
            ),
          ),
        )
        .groupBy(memberships.userId)
    : [];

  return {
    total: totalRow?.n ?? 0,
    rows: rows.map((row) => ({
      ...row,
      orgCount: orgCounts.find((c) => c.userId === row.id)?.n ?? 0,
      isSelf: row.id === user.userId,
    })),
  };
}

// Platform access never shows restricted entries (spec 11 §2).
const visibleAudit = (orgId?: string): SQL | undefined =>
  and(scopeEntryVisibility(auditLogs, { entryView: "authorized" }), orgId ? scopeOrg(auditLogs, { orgId }) : undefined);

/** Latest audit rows, optionally of one organization or action. Payloads are not returned. */
export async function listAuditLogs(
  user: PlatformActor,
  params: { orgId?: string; action?: string; page?: number } = {},
): Promise<{ rows: AuditListItem[]; total: number }> {
  assertSuperAdmin(user);
  const where = and(visibleAudit(params.orgId), params.action ? eq(auditLogs.action, params.action) : undefined);
  const [totalRow] = await user.db.select({ n: count() }).from(auditLogs).where(where);
  const rows = await user.db
    .select({
      id: auditLogs.id,
      createdAt: auditLogs.createdAt,
      action: auditLogs.action,
      summary: auditLogs.summary,
      actorName: users.name,
      actorEmail: users.email,
      orgId: auditLogs.orgId,
      orgName: organizations.name,
    })
    .from(auditLogs)
    .leftJoin(users, eq(users.id, auditLogs.actorUserId))
    .leftJoin(organizations, eq(organizations.id, auditLogs.orgId))
    .where(where)
    .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
    .limit(PLATFORM_PAGE_SIZE)
    .offset(offsetOf(params.page));
  return { total: totalRow?.n ?? 0, rows };
}

/** Distinct audit actions, for the filter. */
export async function listAuditActions(user: PlatformActor, orgId?: string): Promise<string[]> {
  assertSuperAdmin(user);
  const rows = await user.db
    .selectDistinct({ action: auditLogs.action })
    .from(auditLogs)
    .where(visibleAudit(orgId))
    .orderBy(asc(auditLogs.action));
  return rows.map((r) => r.action);
}

/** Users who have a restricted-view PIN in the organization. The hash never leaves the database. */
export async function listOwnerPinUserIds(actor: TenancyActor): Promise<string[]> {
  assertSuperAdmin(actor);
  const rows = await actor.db.select({ userId: ownerPins.userId }).from(ownerPins).where(scopeOrg(ownerPins, actor));
  return rows.map((r) => r.userId);
}
