// Tenancy business rules (spec 05, ADR-0013) against a real database.
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { auditLogs } from "@/core/audit/schema";
import { getAuth } from "@/core/auth/provider";
import { authSessions, users } from "@/core/auth/schema";
import type { RequestContext, UserContext } from "@/core/context";
import { getDb } from "@/core/db";
import { listAccessibleStores } from "@/core/context/tenant";
import { getSetting } from "@/core/settings";
import { memberships } from "@/core/tenancy/schema";
import { truncateRsl } from "../../../../tests/integration/test-db";
import { platformActor } from "../access";
import { getOrganization, getSettingsForm, getStore, listMembers, listOrganizations, listStores } from "../queries";
import {
  createMember,
  createOrganization,
  createStore,
  setMemberPassword,
  setMemberStatus,
  setOrganizationStatus,
  setStoreActive,
  updateEntitlements,
  updateMember,
  updateOrganization,
  updateSettings,
  updateStore,
} from "../service";
import {
  entitlementsUpdateSchema,
  memberUpdateSchema,
  organizationStatusSchema,
  organizationUpdateSchema,
  settingsUpdateSchema,
  storeUpdateSchema,
} from "../validators";
import {
  contextFor,
  createSuperAdmin,
  memberInput,
  organizationInput,
  PASSWORD,
  setupOrg,
  storeInput,
} from "./fixtures";

type Org = Awaited<ReturnType<typeof setupOrg>>;

const NEW_PASSWORD = "another-horse-battery";
let admin: UserContext;
let a: Org;
let b: Org;
let orgAdmin: RequestContext;
let orgAdminMembership: string;

const access = (membershipId: string, role: string, storeIds: string[] = []) =>
  memberUpdateSchema.parse({ membershipId, role, allStores: storeIds.length === 0, storeIds });

beforeAll(async () => {
  await truncateRsl();
  admin = await createSuperAdmin();
  a = await setupOrg(admin, "Purnima Enterprise", "owner-a@example.com");
  b = await setupOrg(admin, "Sharma Paints", "owner-b@example.com");
  const created = await createMember(a.ctx, memberInput("admin-a@example.com", "admin"));
  orgAdminMembership = created.membershipId;
  orgAdmin = await contextFor(created.userId, a.orgSlug);
});

describe("createOrganization", () => {
  it("creates the org with entitlements, first store and owner, audited", async () => {
    const detail = await getOrganization(a.ctx);
    expect(detail.organization).toMatchObject({ name: "Purnima Enterprise", slug: "purnima-enterprise", notes: null });
    expect(detail.entitlements).toMatchObject({ "stores.max": 5, "users.max": 10 });
    expect(a.ctx).toMatchObject({ role: "owner", allStores: true });
    const actions = await getDb().select().from(auditLogs).where(eq(auditLogs.orgId, a.orgId));
    expect(actions.map((r) => r.action)).toEqual(
      expect.arrayContaining(["organization.create", "store.create", "member.create"]),
    );
  });

  it("derives a free slug, rejects a taken one and needs the super admin", async () => {
    const again = await createOrganization(admin, organizationInput("Purnima Enterprise", "owner-a@example.com"));
    expect(again).toMatchObject({
      orgSlug: "purnima-enterprise-2",
      owner: { existingAccount: true, passwordReplaced: true },
    });
    const taken = { ...organizationInput("X", "x@example.com"), slug: a.orgSlug };
    await expect(createOrganization(admin, taken)).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(createOrganization(a.ctx, organizationInput("Y", "y@example.com"))).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});

describe("limits", () => {
  let org: Org;
  let secondStore: string;

  beforeAll(async () => {
    org = await setupOrg(admin, "Limit Traders", "owner-l@example.com", { stores: 2, users: 2 });
    secondStore = (await createStore(org.ctx, storeInput("second"))).storeId;
  });

  it("enforces stores.max on active stores", async () => {
    await expect(createStore(org.ctx, storeInput("third"))).rejects.toMatchObject({ code: "LIMIT_REACHED" });
    await setStoreActive(org.ctx, { storeId: secondStore, isActive: false });
    await createStore(org.ctx, storeInput("third"));
    await expect(setStoreActive(org.ctx, { storeId: secondStore, isActive: true })).rejects.toMatchObject({
      code: "LIMIT_REACHED",
    });
    await expect(createStore(org.ctx, storeInput("main"))).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("enforces users.max on active memberships", async () => {
    const first = await createMember(org.ctx, memberInput("one@example.com", "viewer"));
    await expect(createMember(org.ctx, memberInput("two@example.com", "viewer"))).rejects.toMatchObject({
      code: "LIMIT_REACHED",
    });
    expect(await getDb().select().from(users).where(eq(users.email, "two@example.com"))).toHaveLength(0);
    await setMemberStatus(org.ctx, { membershipId: first.membershipId, status: "disabled" });
    await createMember(org.ctx, memberInput("two@example.com", "viewer"));
    await expect(
      setMemberStatus(org.ctx, { membershipId: first.membershipId, status: "active" }),
    ).rejects.toMatchObject({ code: "LIMIT_REACHED" });
  });

  it("allows lowering a limit below usage", async () => {
    const input = entitlementsUpdateSchema.parse({ entitlements: [{ key: "stores.max", value: 1 }] });
    const result = await updateEntitlements(platformActor(admin, org.orgId), input);
    expect(result).toMatchObject({ entitlements: { "stores.max": 1 }, usage: { activeStores: 2 } });
    await expect(updateEntitlements(org.ctx, input)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("owner rules", () => {
  it("stop an admin from creating, changing, disabling or appointing owners", async () => {
    const owner = a.owner.membershipId;
    await expect(createMember(orgAdmin, memberInput("o2@example.com", "owner"))).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(updateMember(orgAdmin, access(owner, "admin"))).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(setMemberStatus(orgAdmin, { membershipId: owner, status: "disabled" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(updateMember(orgAdmin, access(orgAdminMembership, "owner"))).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    const list = await listMembers(orgAdmin);
    expect(list.find((m) => m.membershipId === owner)).toMatchObject({ canManage: false, canSetPassword: false });
  });

  it("keeps at least one active owner", async () => {
    const owner = a.owner.membershipId;
    await expect(updateMember(a.ctx, access(owner, "admin"))).rejects.toMatchObject({ code: "INVALID_STATE" });
    await expect(setMemberStatus(a.ctx, { membershipId: owner, status: "disabled" })).rejects.toMatchObject({
      code: "INVALID_STATE",
    });
    const second = await createMember(a.ctx, memberInput("second-owner@example.com", "owner"));
    await updateMember(a.ctx, access(second.membershipId, "manager"));
    await updateMember(platformActor(admin, a.orgId), access(second.membershipId, "owner"));
    await setMemberStatus(a.ctx, { membershipId: second.membershipId, status: "disabled" });
    await expect(updateMember(a.ctx, access(owner, "admin"))).rejects.toMatchObject({ code: "INVALID_STATE" });
  });

  it("needs org.users.manage", async () => {
    const manager = await createMember(a.ctx, memberInput("manager@example.com", "manager"));
    const ctx = await contextFor(manager.userId, a.orgSlug);
    await expect(createMember(ctx, memberInput("m2@example.com", "viewer"))).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(listMembers(ctx)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("passwords", () => {
  const set = (actor: Parameters<typeof setMemberPassword>[0], membershipId: string) =>
    setMemberPassword(actor, { membershipId, password: NEW_PASSWORD });

  it("lets an admin set only non-owner, single-organization passwords", async () => {
    const cashier = await createMember(orgAdmin, memberInput("cashier@example.com", "cashier", [a.storeId]));
    await getDb()
      .insert(authSessions)
      .values({ userId: cashier.userId, token: "t1", expiresAt: new Date(Date.now() + 60_000) });
    await set(orgAdmin, cashier.membershipId);
    expect(await getAuth().verifyPassword(cashier.userId, NEW_PASSWORD)).toBe(true);
    expect(await getDb().select().from(authSessions).where(eq(authSessions.userId, cashier.userId))).toHaveLength(0);

    await expect(set(orgAdmin, a.owner.membershipId)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(set(orgAdmin, orgAdminMembership)).rejects.toMatchObject({ code: "FORBIDDEN" });
    // Even an owner may not set another owner's password.
    await expect(set(a.ctx, a.owner.membershipId)).rejects.toMatchObject({ code: "FORBIDDEN" });

    await createMember(platformActor(admin, b.orgId), memberInput("cashier@example.com", "viewer"));
    await expect(set(a.ctx, cashier.membershipId)).rejects.toMatchObject({ code: "FORBIDDEN" });
    const row = (await listMembers(a.ctx)).find((m) => m.membershipId === cashier.membershipId);
    expect(row).toMatchObject({ canSetPassword: false, canManage: true });
  });

  it("never lets an organization reach the platform administrator's password", async () => {
    const input = memberInput("platform@example.com", "viewer", [], { password: NEW_PASSWORD });
    await expect(createMember(a.ctx, input)).rejects.toMatchObject({ code: "FORBIDDEN" });
    // The super admin adds their own account: the password stays.
    const added = await createMember(platformActor(admin, a.orgId), input);
    expect(added).toMatchObject({ existingAccount: true, passwordReplaced: false });
    await expect(set(a.ctx, added.membershipId)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await getAuth().verifyPassword(added.userId, PASSWORD)).toBe(true);
  });

  it("lets nobody set their own password here, the super admin included", async () => {
    const own = (await listMembers(platformActor(admin, a.orgId))).find((m) => m.userId === admin.userId)!;
    expect(own.canSetPassword).toBe(false);
    await expect(set(platformActor(admin, a.orgId), own.membershipId)).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: expect.stringContaining("Account page"),
    });
    expect(await getAuth().verifyPassword(admin.userId, PASSWORD)).toBe(true);
  });

  it("lets the super admin set any password, without logging it", async () => {
    await set(platformActor(admin, b.orgId), b.owner.membershipId);
    expect(await getAuth().verifyPassword(b.owner.userId, NEW_PASSWORD)).toBe(true);
    const rows = await getDb().select().from(auditLogs);
    expect(rows.filter((r) => r.action === "member.set_password").length).toBeGreaterThan(0);
    const dump = JSON.stringify(rows);
    expect(dump).not.toContain(PASSWORD);
    expect(dump).not.toContain(NEW_PASSWORD);
  });
});

describe("existing accounts", () => {
  const LINK_PASSWORD = "linked-horse-battery";
  const input = (email = "owner-b@example.com", password = LINK_PASSWORD) =>
    memberInput(email, "viewer", [], { name: "Someone", password });
  const membershipsOf = (userId: string) => getDb().select().from(memberships).where(eq(memberships.userId, userId));

  it("are not added by an organization's own owner or admin", async () => {
    const before = await membershipsOf(b.owner.userId);
    for (const actor of [a.ctx, orgAdmin]) {
      await expect(createMember(actor, input())).rejects.toMatchObject({
        code: "FORBIDDEN",
        message: expect.stringContaining("platform administrator"),
      });
    }
    expect(await membershipsOf(b.owner.userId)).toEqual(before);
    expect(await getAuth().verifyPassword(b.owner.userId, LINK_PASSWORD)).toBe(false);
  });

  it("are added by the super admin only with a new password, which signs the user out", async () => {
    const platform = platformActor(admin, a.orgId);
    await expect(createMember(platform, input("owner-b@example.com", ""))).rejects.toMatchObject({
      code: "VALIDATION",
    });
    await getDb()
      .insert(authSessions)
      .values({ userId: b.owner.userId, token: "link", expiresAt: new Date(Date.now() + 60_000) });

    const added = await createMember(platform, input());
    expect(added).toMatchObject({ existingAccount: true, passwordReplaced: true, userId: b.owner.userId });
    const [user] = await getDb().select().from(users).where(eq(users.id, b.owner.userId));
    expect(user?.name).toBe("Owner");
    expect(await getAuth().verifyPassword(b.owner.userId, LINK_PASSWORD)).toBe(true);
    expect(await getDb().select().from(authSessions).where(eq(authSessions.userId, b.owner.userId))).toHaveLength(0);
    const rows = await getDb().select().from(auditLogs).where(eq(auditLogs.entityId, b.owner.userId));
    expect(rows.map((r) => r.action)).toContain("member.set_password");
    expect(JSON.stringify(await getDb().select().from(auditLogs))).not.toContain(LINK_PASSWORD);

    await expect(createMember(platform, input())).rejects.toMatchObject({ code: "CONFLICT" });
    await setMemberStatus(a.ctx, { membershipId: added.membershipId, status: "disabled" });
    await expect(createMember(a.ctx, input())).rejects.toMatchObject({
      code: "CONFLICT",
      message: expect.stringContaining("Reactivate"),
    });
    // The other organization is untouched.
    expect(await contextFor(b.owner.userId, b.orgSlug)).toMatchObject({ role: "owner" });
    // The user now opens stores of both organizations.
    await setMemberStatus(a.ctx, { membershipId: added.membershipId, status: "active" });
    const accessible = await listAccessibleStores(getDb(), b.owner.userId);
    expect(accessible.map((o) => o.orgSlug).sort()).toEqual([a.orgSlug, b.orgSlug].sort());
    for (const org of accessible) expect(org.stores.map((s) => s.code)).toContain("main");
  });

  it("are not linked while disabled", async () => {
    const { userId } = await createMember(b.ctx, memberInput("disabled@example.com", "viewer"));
    await getDb().update(users).set({ status: "disabled" }).where(eq(users.id, userId));
    for (const actor of [a.ctx, platformActor(admin, a.orgId)]) {
      await expect(createMember(actor, input("disabled@example.com"))).rejects.toMatchObject({
        code: "INVALID_STATE",
        message: expect.stringContaining("disabled"),
      });
    }
    expect(await membershipsOf(userId)).toHaveLength(1);
    expect(await getAuth().verifyPassword(userId, PASSWORD)).toBe(true);
  });

  it("a new email still requires a password", async () => {
    await expect(
      createMember(a.ctx, memberInput("new@example.com", "viewer", [], { password: "" })),
    ).rejects.toMatchObject({ code: "VALIDATION" });
  });
});

describe("store access and tenant isolation", () => {
  it("requires cashiers to have specific stores of this organization", async () => {
    const input = { ...memberInput("c2@example.com", "cashier", [a.storeId]), allStores: true };
    await expect(createMember(a.ctx, input)).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(createMember(a.ctx, memberInput("c2@example.com", "cashier", [b.storeId]))).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    const created = await createMember(a.ctx, memberInput("c2@example.com", "cashier", [a.storeId]));
    const row = (await listMembers(a.ctx)).find((m) => m.membershipId === created.membershipId);
    expect(row).toMatchObject({ allStores: false, stores: [{ id: a.storeId, code: "main", name: "Main" }] });
    const noStores = { membershipId: created.membershipId, role: "cashier", allStores: false, storeIds: [] } as const;
    await expect(updateMember(a.ctx, { ...noStores, storeIds: [] })).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("answers NOT_FOUND for another organization's ids", async () => {
    const storeUpdate = storeUpdateSchema.parse({ storeId: b.storeId, ...storeInput("hijack") });
    await expect(updateStore(a.ctx, storeUpdate)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(setStoreActive(a.ctx, { storeId: b.storeId, isActive: false })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(getStore(a.ctx, b.storeId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    const other = b.owner.membershipId;
    await expect(updateMember(a.ctx, access(other, "viewer"))).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(setMemberStatus(a.ctx, { membershipId: other, status: "disabled" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(setMemberPassword(a.ctx, { membershipId: other, password: PASSWORD })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    const settings = settingsUpdateSchema.parse({
      storeId: b.storeId,
      values: [{ key: "sales.round_off", value: "none" }],
    });
    await expect(updateSettings(a.ctx, settings)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(getSettingsForm(a.ctx, b.storeId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await listStores(a.ctx)).map((s) => s.orgId)).toEqual([a.orgId]);
    const [untouched] = await getDb()
      .select()
      .from(memberships)
      .where(and(eq(memberships.orgId, b.orgId), eq(memberships.id, other)));
    expect(untouched).toMatchObject({ role: "owner", status: "active" });
  });
});

describe("profile, status and settings", () => {
  it("keeps platform notes for the super admin and records status reasons", async () => {
    const platform = platformActor(admin, b.orgId);
    await updateOrganization(platform, organizationUpdateSchema.parse({ name: "Sharma Paints", notes: "VIP" }));
    await updateOrganization(b.ctx, organizationUpdateSchema.parse({ name: "Sharma & Co", notes: "overwritten" }));
    expect((await getOrganization(platform)).organization).toMatchObject({ name: "Sharma & Co", notes: "VIP" });
    const input = organizationStatusSchema.parse({ status: "suspended", reason: "Payment overdue" });
    await expect(setOrganizationStatus(b.ctx, input)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await setOrganizationStatus(platform, input);
    const [audit] = await getDb().select().from(auditLogs).where(eq(auditLogs.action, "organization.suspend"));
    expect(audit?.summary).toContain("Payment overdue");

    // Org B also has the accounts added to it in the password and existing-account tests.
    const list = await listOrganizations(admin, { search: "sharma", status: "suspended" });
    expect(list).toMatchObject({ total: 1, rows: [{ storesUsed: 1, storesMax: 5, usersUsed: 3, usersMax: 10 }] });
    expect(list.rows[0]?.lastActivityAt).toBeInstanceOf(Date);
    await expect(listOrganizations(a.ctx)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("saves and clears organization and store settings", async () => {
    const save = (storeId: string | null, value: unknown) =>
      updateSettings(
        a.ctx,
        settingsUpdateSchema.parse({ storeId, values: [{ key: "sales.max_discount_pct_without_override", value }] }),
      );
    const effective = () =>
      getSetting({ db: getDb(), orgId: a.orgId, storeId: a.storeId }, "sales.max_discount_pct_without_override");
    await save(null, 15);
    expect(await effective()).toBe(15);
    await save(a.storeId, 5);
    expect(await effective()).toBe(5);
    const form = await getSettingsForm(a.ctx, a.storeId);
    expect(form.find((f) => f.key === "sales.max_discount_pct_without_override")).toMatchObject({
      value: 5,
      ownValue: 5,
      defaultValue: 10,
    });
    expect(form.some((f) => f.key === "documents.max_backdate_days")).toBe(false);
    await save(a.storeId, null);
    expect(await effective()).toBe(15);
  });
});
