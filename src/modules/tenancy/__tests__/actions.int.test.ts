// The self-service actions through defineAction: session, tenant resolution, permissions, suspension.
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { AuthSession } from "@/core/auth/provider";
import type { UserContext } from "@/core/context";
import { getDb } from "@/core/db";
import { stores } from "@/core/tenancy/schema";
import { truncateRsl } from "../../../../tests/integration/test-db";
import { platformActor } from "../access";
import { createStoreAction, updateMemberAction, updateStoreAction } from "../actions";
import { createMember, setOrganizationStatus, updateMember } from "../service";
import { getOrganization } from "../queries";
import { memberUpdateSchema, organizationStatusSchema } from "../validators";
import { contextFor, createSuperAdmin, memberInput, setupOrg } from "./fixtures";

const current = vi.hoisted(() => ({ userId: null as string | null }));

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
          platformRole: null,
          expiresAt: new Date(Date.now() + 60_000),
        }
      : null;
  return { ...original, getAuth: () => ({ ...original.getAuth(), getSession }) };
});

type Org = Awaited<ReturnType<typeof setupOrg>>;
let admin: UserContext;
let a: Org;
let b: Org;
let managerId: string;

const storeForm = (code: string) => ({
  code,
  name: code,
  gstRegistrationType: "unregistered" as const,
  docPrefix: code.slice(0, 6),
});

beforeAll(async () => {
  await truncateRsl();
  admin = await createSuperAdmin();
  a = await setupOrg(admin, "Alpha", "owner-a@example.com", { stores: 2 });
  b = await setupOrg(admin, "Beta", "owner-b@example.com");
  managerId = (await createMember(a.ctx, memberInput("manager@example.com", "manager"))).userId;
});

describe("tenancy actions", () => {
  it("needs a session, membership and permission", async () => {
    current.userId = null;
    expect(await createStoreAction({ orgSlug: a.orgSlug }, storeForm("x"))).toMatchObject({
      ok: false,
      error: { code: "UNAUTHENTICATED" },
    });
    current.userId = managerId;
    expect(await createStoreAction({ orgSlug: a.orgSlug }, storeForm("x"))).toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
    current.userId = a.owner.userId;
    expect(await createStoreAction({ orgSlug: b.orgSlug }, storeForm("x"))).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
  });

  it("answers NOT_FOUND for another organization's ids", async () => {
    current.userId = a.owner.userId;
    const store = await updateStoreAction({ orgSlug: a.orgSlug }, { storeId: b.storeId, ...storeForm("hijack") });
    expect(store).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
    const member = await updateMemberAction(
      { orgSlug: a.orgSlug },
      { membershipId: b.owner.membershipId, role: "viewer", allStores: true, storeIds: [] },
    );
    expect(member).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
    const [row] = await getDb().select().from(stores).where(eq(stores.id, b.storeId));
    expect(row?.code).toBe("main");
  });

  it("returns field errors and limit errors", async () => {
    current.userId = a.owner.userId;
    const invalid = await createStoreAction(
      { orgSlug: a.orgSlug },
      { ...storeForm("settings"), gstRegistrationType: "regular" },
    );
    expect(invalid).toMatchObject({ ok: false, error: { code: "VALIDATION" } });
    expect(!invalid.ok && Object.keys(invalid.error.fieldErrors ?? {})).toContain("code");
    expect(await createStoreAction({ orgSlug: a.orgSlug }, storeForm("two"))).toMatchObject({ ok: true });
    expect(await createStoreAction({ orgSlug: a.orgSlug }, storeForm("three"))).toMatchObject({
      ok: false,
      error: { code: "LIMIT_REACHED" },
    });
  });

  it("makes a suspended organization read-only for members but not for the super admin", async () => {
    const platform = platformActor(admin, b.orgId);
    await setOrganizationStatus(platform, organizationStatusSchema.parse({ status: "suspended", reason: "Unpaid" }));
    current.userId = b.owner.userId;
    expect(await createStoreAction({ orgSlug: b.orgSlug }, storeForm("new-one"))).toMatchObject({
      ok: false,
      error: { code: "ORG_SUSPENDED" },
    });
    // Reads keep working and the platform console can still change it.
    const ctx = await contextFor(b.owner.userId, b.orgSlug);
    expect((await getOrganization(ctx)).organization.status).toBe("suspended");
    const role = memberUpdateSchema.parse({ membershipId: b.owner.membershipId, role: "owner", allStores: true });
    await expect(updateMember(platform, role)).resolves.toBeUndefined();
  });
});
