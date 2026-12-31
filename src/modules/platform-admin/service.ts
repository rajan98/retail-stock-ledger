// Rules for platform-wide user accounts (spec modules/platform-admin §2). Organizations are managed by the
// tenancy module. Passwords are never logged or audited.
import "server-only";
import { and, asc, eq, ne } from "drizzle-orm";
import { recordAudit } from "@/core/audit";
import { getAuth } from "@/core/auth/provider";
import { users } from "@/core/auth/schema";
import { withTransaction, type Tx } from "@/core/db";
import { AppError } from "@/core/errors";
import { assertAccountNotOnlyOwner, assertSuperAdmin, type PlatformActor } from "@/modules/tenancy";
import type { SuperAdminInput, UserPasswordInput, UserStatusInput } from "./validators";

/**
 * Locks every super admin row and then the target, so concurrent changes of platform accounts are serialized
 * and the "one active super admin" rule cannot be raced.
 */
async function lockUser(tx: Tx, userId: string) {
  await tx
    .select({ id: users.id })
    .from(users)
    .where(eq(users.platformRole, "super_admin"))
    .orderBy(asc(users.id))
    .for("update");
  const [user] = await tx
    .select({ id: users.id, email: users.email, status: users.status, platformRole: users.platformRole })
    .from(users)
    .where(eq(users.id, userId))
    .for("update");
  if (!user) throw new AppError("NOT_FOUND", "User not found.");
  return user;
}

async function assertAnotherSuperAdmin(tx: Tx, userId: string): Promise<void> {
  const [other] = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(ne(users.id, userId), eq(users.platformRole, "super_admin"), eq(users.status, "active")))
    .limit(1);
  if (!other) throw new AppError("INVALID_STATE", "At least one active super admin must remain.");
}

/** Disables (signing the user out everywhere) or enables an account, across all organizations. */
export async function setUserStatus(actor: PlatformActor, input: UserStatusInput): Promise<void> {
  assertSuperAdmin(actor);
  const disabling = input.status === "disabled";
  if (disabling && input.userId === actor.userId) {
    throw new AppError("INVALID_STATE", "You cannot disable your own account.");
  }
  await withTransaction(actor, async (tx) => {
    const user = await lockUser(tx, input.userId);
    if (user.status === input.status) return;
    if (disabling) {
      if (user.platformRole === "super_admin") await assertAnotherSuperAdmin(tx, user.id);
      await assertAccountNotOnlyOwner(tx, user.id);
    }
    await tx.update(users).set({ status: input.status, updatedBy: actor.userId }).where(eq(users.id, user.id));
    if (disabling) await getAuth().revokeSessions(tx, user.id);
    await recordAudit(tx, actor, {
      action: disabling ? "user.disable" : "user.enable",
      entityType: "user",
      entityId: user.id,
      orgId: null,
      storeId: null,
      summary: `${disabling ? "Disabled" : "Enabled"} account ${user.email}`,
      before: { status: user.status },
      after: { status: input.status },
    });
  });
}

/** Sets a new password for another user and signs them out everywhere. */
export async function setUserPassword(actor: PlatformActor, input: UserPasswordInput): Promise<void> {
  assertSuperAdmin(actor);
  // Changing one's own password needs the current one (spec 05 §1.1).
  if (input.userId === actor.userId) {
    throw new AppError("INVALID_STATE", "Change your own password on the Account page.");
  }
  await withTransaction(actor, async (tx) => {
    const user = await lockUser(tx, input.userId);
    await getAuth().setPassword(tx, user.id, input.password);
    await recordAudit(tx, actor, {
      action: "user.set_password",
      entityType: "user",
      entityId: user.id,
      orgId: null,
      storeId: null,
      summary: `Set a new password for ${user.email}`,
    });
  });
}

/**
 * Promotes to or demotes from platform super admin. Promotion sets a new password and signs the user out
 * everywhere, because someone else may know the current one (ADR-0013). Nobody can demote themselves.
 */
export async function setSuperAdmin(actor: PlatformActor, input: SuperAdminInput): Promise<void> {
  assertSuperAdmin(actor);
  if (!input.superAdmin && input.userId === actor.userId) {
    throw new AppError("INVALID_STATE", "You cannot remove your own super admin role.");
  }
  await withTransaction(actor, async (tx) => {
    const user = await lockUser(tx, input.userId);
    const platformRole = input.superAdmin ? ("super_admin" as const) : null;
    if (user.platformRole === platformRole) return;
    if (!input.superAdmin) await assertAnotherSuperAdmin(tx, user.id);
    await tx.update(users).set({ platformRole, updatedBy: actor.userId }).where(eq(users.id, user.id));
    if (input.superAdmin) {
      if (!input.password) throw new AppError("VALIDATION", "Enter a new password for the new super admin.");
      await getAuth().setPassword(tx, user.id, input.password);
    }
    await recordAudit(tx, actor, {
      action: input.superAdmin ? "user.promote_super_admin" : "user.demote_super_admin",
      entityType: "user",
      entityId: user.id,
      orgId: null,
      storeId: null,
      summary: input.superAdmin
        ? `Made ${user.email} a super admin and set a new password`
        : `Removed ${user.email} as super admin`,
      before: { platformRole: user.platformRole },
      after: { platformRole },
    });
  });
}
