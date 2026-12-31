// Platform-user rules, console read models and the platform actions against a real database.
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { auditLogs } from "@/core/audit/schema";
import { getAuth, type AuthSession } from "@/core/auth/provider";
import { authSessions, ownerPins, users } from "@/core/auth/schema";
import type { UserContext } from "@/core/context";
import { getDb } from "@/core/db";
import { newId } from "@/core/ids";
import { truncateRsl } from "../../../../tests/integration/test-db";
import { createMember } from "../../tenancy/service";
import { createSuperAdmin, memberInput, PASSWORD, setupOrg, userContext } from "../../tenancy/__tests__/fixtures";
import {
  clearOwnerPinAction,
  createStoreForOrgAction,
  setSuperAdminAction,
  setUserPasswordAction,
  setUserStatusAction,
  updateEntitlementsForOrgAction,
  updateOrganizationForOrgAction,
  updateStoreForOrgAction,
} from "../actions";
import { getOrgStatusCounts, listAuditLogs, listOwnerPinUserIds, listPlatformUsers } from "../queries";
import { setSuperAdmin, setUserPassword, setUserStatus } from "../service";

const current = vi.hoisted(() => ({ userId: null as string | null, superAdmin: false }));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/core/auth/provider", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/core/auth/provider")>();
  const getSession = async (): Promise<AuthSession | null> =>
    current.userId
      ? {
          sessionId: "01900000-0000-7000-8000-000000000000",
          userId: current.userId,
          email: "test@example.com",
          name: "Test",
          platformRole: current.superAdmin ? "super_admin" : null,
          expiresAt: new Date(Date.now() + 60_000),
        }
      : null;
  return { ...original, getAuth: () => ({ ...original.getAuth(), getSession }) };
});

type Org = Awaited<ReturnType<typeof setupOrg>>;

const NEW_PASSWORD = "another-horse-battery";
let admin: UserContext;
let org: Org;
let managerId: string;

const signInAs = (userId: string | null, superAdmin = false) => Object.assign(current, { userId, superAdmin });

async function addSession(userId: string): Promise<void> {
  await getDb()
    .insert(authSessions)
    .values({ userId, token: newId(), expiresAt: new Date(Date.now() + 60_000) });
}

const sessionsOf = async (userId: string) =>
  (await getDb().select().from(authSessions).where(eq(authSessions.userId, userId))).length;

const userRow = async (userId: string) => (await getDb().select().from(users).where(eq(users.id, userId)))[0]!;

const auditOf = (entityId: string, action: string) =>
  getDb()
    .select()
    .from(auditLogs)
    .where(and(eq(auditLogs.entityId, entityId), eq(auditLogs.action, action)));

beforeAll(async () => {
  await truncateRsl();
  admin = await createSuperAdmin();
  org = await setupOrg(admin, "Alpha", "owner@example.com", { stores: 2 });
  managerId = (await createMember(org.ctx, memberInput("manager@example.com", "manager"))).userId;
});

describe("platform access", () => {
  it("is refused to everyone but the super admin", async () => {
    const attempts = [
      () => setUserStatusAction({ userId: managerId, status: "disabled" }),
      () => setUserPasswordAction({ userId: managerId, password: NEW_PASSWORD }),
      () => setSuperAdminAction({ userId: org.owner.userId, superAdmin: true, password: NEW_PASSWORD }),
      () => clearOwnerPinAction({ orgId: org.orgId, userId: org.owner.userId }),
      () => updateEntitlementsForOrgAction(org.orgId, { entitlements: [{ key: "stores.max", value: 99 }] }),
      () => updateOrganizationForOrgAction(org.orgId, { name: "Hijacked" }),
    ];
    for (const attempt of attempts) {
      signInAs(null);
      expect(await attempt()).toMatchObject({ ok: false, error: { code: "UNAUTHENTICATED" } });
      signInAs(org.owner.userId);
      expect(await attempt()).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    }
    await expect(setUserStatus(org.ctx, { userId: managerId, status: "disabled" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(setSuperAdmin(org.ctx, { userId: managerId, superAdmin: true })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(listPlatformUsers(org.ctx)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(listAuditLogs(org.ctx)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await userRow(managerId)).toMatchObject({ status: "active", platformRole: null });
  });
});

describe("own account and the last super admin", () => {
  it("cannot be demoted, disabled or given a new password by oneself", async () => {
    await expect(setSuperAdmin(admin, { userId: admin.userId, superAdmin: false })).rejects.toMatchObject({
      code: "INVALID_STATE",
    });
    await expect(setUserStatus(admin, { userId: admin.userId, status: "disabled" })).rejects.toMatchObject({
      code: "INVALID_STATE",
    });
    await expect(setUserPassword(admin, { userId: admin.userId, password: NEW_PASSWORD })).rejects.toMatchObject({
      code: "INVALID_STATE",
    });
    expect(await userRow(admin.userId)).toMatchObject({ status: "active", platformRole: "super_admin" });
  });

  it("always keeps one active super admin", async () => {
    // A request that still carries the role while the database has only one active super admin.
    const stale = userContext(managerId, "super_admin");
    const demote = { userId: admin.userId, superAdmin: false };
    const disable = { userId: admin.userId, status: "disabled" as const };
    await expect(setSuperAdmin(stale, demote)).rejects.toMatchObject({ code: "INVALID_STATE" });
    await expect(setUserStatus(stale, disable)).rejects.toMatchObject({ code: "INVALID_STATE" });

    // A disabled super admin does not count.
    const second = await createSuperAdmin("second@example.com");
    await setUserStatus(admin, { userId: second.userId, status: "disabled" });
    await expect(setSuperAdmin(stale, demote)).rejects.toMatchObject({ code: "INVALID_STATE" });
    await setUserStatus(admin, { userId: second.userId, status: "active" });
    await setSuperAdmin(second, demote);
    expect((await userRow(admin.userId)).platformRole).toBeNull();
    await setSuperAdmin(second, { userId: admin.userId, superAdmin: true, password: PASSWORD });
    await setSuperAdmin(admin, { userId: second.userId, superAdmin: false });
    expect((await userRow(second.userId)).platformRole).toBeNull();
    expect(await auditOf(second.userId, "user.demote_super_admin")).toHaveLength(1);
  });
});

describe("super admin promotion", () => {
  it("needs a new password, which signs the user out; demotion needs none", async () => {
    const { userId } = await createMember(org.ctx, memberInput("promoted@example.com", "viewer"));
    await addSession(userId);
    await expect(setSuperAdmin(admin, { userId, superAdmin: true })).rejects.toMatchObject({ code: "VALIDATION" });
    signInAs(admin.userId, true);
    const missing = await setSuperAdminAction({ userId, superAdmin: true });
    expect(!missing.ok && Object.keys(missing.error.fieldErrors ?? {})).toEqual(["password"]);
    expect(await userRow(userId)).toMatchObject({ platformRole: null });
    expect(await sessionsOf(userId)).toBe(1);

    expect(await setSuperAdminAction({ userId, superAdmin: true, password: NEW_PASSWORD })).toMatchObject({ ok: true });
    expect((await userRow(userId)).platformRole).toBe("super_admin");
    expect(await sessionsOf(userId)).toBe(0);
    expect(await getAuth().verifyPassword(userId, NEW_PASSWORD)).toBe(true);
    const rows = await auditOf(userId, "user.promote_super_admin");
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(NEW_PASSWORD);

    await addSession(userId);
    expect(await setSuperAdminAction({ userId, superAdmin: false })).toMatchObject({ ok: true });
    expect((await userRow(userId)).platformRole).toBeNull();
    expect(await sessionsOf(userId)).toBe(1);
  });
});

describe("accounts", () => {
  it("revokes sessions when disabling, and enables again", async () => {
    await addSession(managerId);
    await addSession(managerId);
    await setUserStatus(admin, { userId: managerId, status: "disabled" });
    expect(await sessionsOf(managerId)).toBe(0);
    expect((await userRow(managerId)).status).toBe("disabled");
    const [row] = await auditOf(managerId, "user.disable");
    expect(row).toMatchObject({ orgId: null, actorUserId: admin.userId });

    await setUserStatus(admin, { userId: managerId, status: "active" });
    expect((await userRow(managerId)).status).toBe("active");
    expect(await auditOf(managerId, "user.enable")).toHaveLength(1);
  });

  it("sets a password, revokes sessions and never audits the password", async () => {
    await addSession(managerId);
    signInAs(admin.userId, true);
    expect(await setUserPasswordAction({ userId: managerId, password: NEW_PASSWORD })).toMatchObject({ ok: true });
    expect(await sessionsOf(managerId)).toBe(0);
    expect(await getAuth().verifyPassword(managerId, NEW_PASSWORD)).toBe(true);
    expect(await getAuth().verifyPassword(managerId, PASSWORD)).toBe(false);
    const rows = await auditOf(managerId, "user.set_password");
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(NEW_PASSWORD);
  });

  it("does not disable the only active owner of an organization", async () => {
    const ownerId = org.owner.userId;
    await expect(setUserStatus(admin, { userId: ownerId, status: "disabled" })).rejects.toMatchObject({
      code: "INVALID_STATE",
      message: expect.stringContaining("Alpha"),
    });
    await createMember(org.ctx, memberInput("co-owner@example.com", "owner"));
    await setUserStatus(admin, { userId: ownerId, status: "disabled" });
    expect((await userRow(ownerId)).status).toBe("disabled");
    await setUserStatus(admin, { userId: ownerId, status: "active" });
  });
});

describe("organization actions", () => {
  it("applies to the bound organization and reports field errors on the form fields", async () => {
    signInAs(admin.userId, true);
    expect(await updateOrganizationForOrgAction(org.orgId, { name: "Alpha", notes: "VIP" })).toMatchObject({
      ok: true,
    });
    const invalid = await updateOrganizationForOrgAction(org.orgId, { name: "" });
    expect(!invalid.ok && Object.keys(invalid.error.fieldErrors ?? {})).toEqual(["name"]);

    const store = await createStoreForOrgAction(org.orgId, {
      code: "two",
      name: "Two",
      gstRegistrationType: "unregistered",
      docPrefix: "TW",
    });
    expect(store).toMatchObject({ ok: true, data: { code: "two" } });
    const updated = await updateStoreForOrgAction(org.orgId, {
      storeId: store.ok ? store.data.storeId : "",
      code: "two",
      name: "Second",
      gstRegistrationType: "unregistered",
      docPrefix: "TW",
    });
    expect(updated).toMatchObject({ ok: true });
    const lowered = await updateEntitlementsForOrgAction(org.orgId, {
      entitlements: [{ key: "stores.max", value: "1" }],
    });
    expect(lowered).toMatchObject({ ok: true, data: { usage: { activeStores: 2 } } });
  });

  it("clears an owner's PIN and audits it", async () => {
    const userId = org.owner.userId;
    await getDb().insert(ownerPins).values({ orgId: org.orgId, userId, pinHash: "not-a-real-hash" });
    const actor = { ...admin, orgId: org.orgId, role: null };
    expect(await listOwnerPinUserIds(actor)).toEqual([userId]);

    signInAs(admin.userId, true);
    expect(await clearOwnerPinAction({ orgId: org.orgId, userId })).toMatchObject({ ok: true });
    expect(await listOwnerPinUserIds(actor)).toEqual([]);
    expect(await auditOf(userId, "owner_pin.clear")).toHaveLength(1);
  });
});

describe("console read models", () => {
  it("counts organizations and lists users with their memberships", async () => {
    expect(await getOrgStatusCounts(admin)).toEqual({ trial: 0, active: 1, suspended: 0 });
    const { rows, total } = await listPlatformUsers(admin, { search: "OWNER@example" });
    expect(total).toBe(2);
    expect(rows.find((r) => r.email === "owner@example.com")).toMatchObject({ orgCount: 1, isSelf: false });
    expect((await listPlatformUsers(admin, { search: "%" })).total).toBe(0);
  });

  it("filters the audit log and hides restricted rows", async () => {
    await getDb().insert(auditLogs).values({
      orgId: org.orgId,
      action: "test.restricted",
      entityType: "test",
      summary: "restricted",
      entryVisibility: "internal",
    });
    const all = await listAuditLogs(admin, { orgId: org.orgId });
    expect(all.total).toBeGreaterThan(0);
    expect(all.rows.every((r) => r.orgName === "Alpha")).toBe(true);
    expect((await listAuditLogs(admin, { action: "test.restricted" })).total).toBe(0);
    const created = await listAuditLogs(admin, { action: "organization.create" });
    expect(created.rows[0]).toMatchObject({ actorEmail: "platform@example.com", orgId: org.orgId });
  });
});
