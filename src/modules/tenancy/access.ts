// Who may act on an organization. Shared by services and queries so the rules exist once.
import "server-only";
import { ROLE_PERMISSIONS, type Permission } from "@/core/auth/permissions";
import type { PlatformRole } from "@/core/auth/types";
import type { UserContext } from "@/core/context";
import type { Db, Tx } from "@/core/db";
import { AppError } from "@/core/errors";
import type { OrgRole } from "@/core/tenancy/types";

/** A signed-in user without an organization role (platform console). A `UserContext` fits. */
export type PlatformActor = {
  db: Db | Tx;
  userId: string;
  platformRole: PlatformRole | null;
  requestId?: string;
  ip?: string;
  userAgent?: string | null;
};

/**
 * A user acting on one organization. A tenant `RequestContext` fits as is; the platform console builds one with
 * `platformActor(user, orgId)` (`role: null`, allowed only for the super admin).
 */
export type TenancyActor = PlatformActor & { orgId: string; role: OrgRole | null };

export function assertSuperAdmin(actor: PlatformActor): void {
  if (actor.platformRole !== "super_admin") {
    throw new AppError("FORBIDDEN", "Only the platform administrator can do this.");
  }
}

/** Actor of a platform console request on organization `orgId`. */
export function platformActor(user: UserContext, orgId: string): TenancyActor {
  assertSuperAdmin(user);
  return { ...user, orgId, role: null };
}

export function can(actor: TenancyActor, ...anyOf: Permission[]): boolean {
  if (actor.platformRole === "super_admin") return true;
  const role = actor.role;
  return role !== null && anyOf.some((p) => ROLE_PERMISSIONS[role].has(p));
}

/** Throws `FORBIDDEN` unless the actor has one of the permissions (or is the super admin). */
export function assertCan(actor: TenancyActor, ...anyOf: Permission[]): void {
  if (!can(actor, ...anyOf)) throw new AppError("FORBIDDEN", "You do not have permission to do this.");
}

/** Owners can only be created, changed or disabled by an owner or the super admin. */
export function mayManageOwners(actor: TenancyActor): boolean {
  return actor.platformRole === "super_admin" || actor.role === "owner";
}

export type PasswordTarget = {
  userId: string;
  platformRole: PlatformRole | null;
  /** Every membership of the account, in all organizations, active or disabled. */
  memberships: { orgId: string; role: OrgRole }[];
};

/**
 * Why `actor` may not set the target's password, or null (spec 05 §1.1, ADR-0013). Nobody sets their own password
 * here, super admin included. Org administrators are limited to non-owners whose only membership is their
 * organization; platform administrators are never reachable for them.
 */
export function passwordSetDenial(actor: TenancyActor, target: PasswordTarget): string | null {
  if (target.userId === actor.userId) return "Change your own password on the Account page.";
  if (actor.platformRole === "super_admin") return null;
  if (!can(actor, "org.users.manage")) return "You do not have permission to do this.";
  if (target.platformRole === "super_admin" || target.memberships.some((m) => m.role === "owner")) {
    return "Only the platform administrator can set this password.";
  }
  if (target.memberships.length !== 1 || target.memberships[0]!.orgId !== actor.orgId) {
    return "This user also belongs to another organization. Only the platform administrator can set the password.";
  }
  return null;
}
