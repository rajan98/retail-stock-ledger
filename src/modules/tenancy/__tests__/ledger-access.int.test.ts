// Restricted views end to end on the server (spec 11 §2): PIN, grants, scope, expiry and every revocation.
import { and, desc, eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { auditLogs } from "@/core/audit/schema";
import { requireLedgerAccess, resolveEntryView } from "@/core/auth/ledger-access";
import { getAuth, type AuthSession } from "@/core/auth/provider";
import { authAccounts, authSessions, ledgerUnlocks, ownerPins } from "@/core/auth/schema";
import type { RequestContext, UserContext } from "@/core/context";
import { buildRequestContext } from "@/core/context/tenant";
import { getDb } from "@/core/db";
import { setEntitlement } from "@/core/entitlements";
import { newId } from "@/core/ids";
import { memberships } from "@/core/tenancy/schema";
import { truncateRsl } from "../../../../tests/integration/test-db";
import { platformActor } from "../access";
import {
  clearOwnerPin,
  getLedgerStatus,
  lockLedger,
  setOwnerPin,
  switchLedgerView,
  unlockLedger,
} from "../ledger-access";
import { getLedgerStatusAction, lockLedgerAction, unlockLedgerAction } from "../ledger-actions";
import { ownerPinSchema, unlockSchema } from "../ledger-validators";
import { createMember, createStore, setMemberStatus, updateMember } from "../service";
import { memberStatusSchema, memberUpdateSchema } from "../validators";
import { createSuperAdmin, memberInput, PASSWORD, setupOrg, storeInput, userContext } from "./fixtures";

const current = vi.hoisted(() => ({ userId: null as string | null, sessionId: "" }));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/core/auth/provider", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/core/auth/provider")>();
  const getSession = async (): Promise<AuthSession | null> =>
    current.userId
      ? {
          sessionId: current.sessionId,
          userId: current.userId,
          email: "test@example.com",
          name: "Test",
          platformRole: null,
          expiresAt: new Date(Date.now() + 60_000),
        }
      : null;
  return { ...original, getAuth: () => ({ ...original.getAuth(), getSession }) };
});

const PIN = "482915";
type Org = Awaited<ReturnType<typeof setupOrg>>;
type Signed = { userId: string; sessionId: string };

let admin: UserContext;
let org: Org;
let owner: Signed;

async function signedIn(userId: string): Promise<Signed> {
  const [session] = await getDb()
    .insert(authSessions)
    .values({ userId, token: newId(), expiresAt: new Date(Date.now() + 3_600_000) })
    .returning({ id: authSessions.id });
  return { userId, sessionId: session!.id };
}

/** A fresh request of `who`: a store page, or the overview when `storeCode` is null. */
async function ctxFor(who: Signed, storeCode: string | null = "main"): Promise<RequestContext> {
  const user = { ...userContext(who.userId), sessionId: who.sessionId };
  const ctx = await buildRequestContext(user, org.orgSlug, storeCode);
  if (!ctx) throw new Error("No access");
  return ctx;
}

const viewOf = async (who: Signed, storeCode: string | null = "main") => (await ctxFor(who, storeCode)).entryView;

const pinInput = (newPin: string, currentPin?: string, password = PASSWORD) =>
  ownerPinSchema.parse({ password, currentPin, newPin, confirmPin: newPin });

const unlock = async (who: Signed, { pin = PIN, view = "internal", storeCode = "main" as string | null } = {}) =>
  unlockLedger(await ctxFor(who, storeCode), unlockSchema.parse({ pin, view }));

const enable = (on: boolean) => setEntitlement(getDb(), org.orgId, "ledger.internal", on, admin.userId);

const failed = (code: string) => expect.objectContaining({ code });

/** A second owner or admin, with a session. */
async function addMemberSignedIn(email: string, role: "owner" | "admin") {
  const member = await createMember(org.ctx, memberInput(email, role));
  return { ...(await signedIn(member.userId)), membershipId: member.membershipId };
}

beforeAll(async () => {
  await truncateRsl();
  admin = await createSuperAdmin();
  org = await setupOrg(admin, "Ledger", "owner-ledger@example.com", { stores: 3, users: 20 });
  await createStore(org.ctx, storeInput("second"));
  owner = await signedIn(org.owner.userId);
});

describe("before the feature is turned on", () => {
  it("is off by default and cannot be unlocked", async () => {
    const ctx = await ctxFor(owner);
    expect(ctx.entryView).toBe("authorized");
    expect(await getLedgerStatus(ctx)).toEqual({ available: false, hasPin: false, view: "authorized", secondsLeft: 0 });
    await setOwnerPin(ctx, pinInput(PIN));
    await expect(unlock(owner)).rejects.toEqual(failed("FEATURE_DISABLED"));
  });
});

describe("owner PIN", () => {
  beforeAll(() => enable(true));

  it("validates the format", () => {
    for (const newPin of ["12345", "1234567", "12345a", "000000", "123456", "654321"]) {
      expect(ownerPinSchema.safeParse({ password: PASSWORD, newPin, confirmPin: newPin }).success, newPin).toBe(false);
    }
    expect(ownerPinSchema.safeParse({ password: PASSWORD, newPin: PIN, confirmPin: "482916" }).success).toBe(false);
  });

  it("needs the password again, and the current PIN to replace it", async () => {
    const second = await addMemberSignedIn("owner-two@example.com", "owner");
    const ctx = await ctxFor(second);
    await expect(setOwnerPin(ctx, pinInput(PIN, undefined, "wrong-password-1"))).rejects.toEqual(failed("FORBIDDEN"));
    await setOwnerPin(ctx, pinInput(PIN));
    await expect(setOwnerPin(ctx, pinInput("730164"))).rejects.toEqual(failed("FORBIDDEN"));
    await expect(setOwnerPin(ctx, pinInput("730164", "111222"))).rejects.toEqual(failed("FORBIDDEN"));
    await setOwnerPin(ctx, pinInput("730164", PIN));
    await expect(unlock(second)).rejects.toEqual(failed("FORBIDDEN"));
    expect((await unlock(second, { pin: "730164" })).view).toBe("internal");
  });

  it("stores only a salted hash", async () => {
    const rows = await getDb().select().from(ownerPins);
    expect(rows).toHaveLength(2);
    for (const row of rows) expect(row.pinHash).not.toContain(PIN);
  });

  it("is refused for anyone but an owner", async () => {
    const orgAdmin = await addMemberSignedIn("admin@example.com", "admin");
    await expect(setOwnerPin(await ctxFor(orgAdmin), pinInput(PIN))).rejects.toEqual(failed("FORBIDDEN"));
    await expect(unlock(orgAdmin)).rejects.toEqual(failed("FORBIDDEN"));
    expect((await getLedgerStatus(await ctxFor(orgAdmin))).available).toBe(false);
    // Even a forged grant row does nothing for a non-owner.
    await getDb().insert(ownerPins).values({ orgId: org.orgId, userId: orgAdmin.userId, pinHash: "x" });
    await getDb()
      .insert(ledgerUnlocks)
      .values({
        orgId: org.orgId,
        userId: orgAdmin.userId,
        sessionId: orgAdmin.sessionId,
        storeId: org.storeId,
        purpose: "views",
        expiresAt: new Date(Date.now() + 60_000),
      });
    expect(await viewOf(orgAdmin)).toBe("authorized");
  });
});

describe("grants", () => {
  beforeEach(async () => {
    await enable(true);
    await unlock(owner);
  });

  it("is rechecked when an internal document is posted", async () => {
    const ctx = await ctxFor(owner);
    const recheck = () => getDb().transaction((tx) => requireLedgerAccess(tx, ctx, "internal"));
    await recheck();
    await lockLedger(ctx);
    // The request context still says internal; the transaction sees the revocation.
    expect(ctx.entryView).toBe("internal");
    await expect(recheck()).rejects.toEqual(failed("FORBIDDEN"));
    await getDb().transaction((tx) => requireLedgerAccess(tx, ctx, "authorized"));
  });

  it("unlocks exactly one store for one session for 10 minutes", async () => {
    expect(await viewOf(owner)).toBe("internal");
    expect(await viewOf(owner, null)).toBe("authorized");
    expect(await viewOf(await signedIn(owner.userId))).toBe("authorized");

    const [grant] = await getDb().select().from(ledgerUnlocks).orderBy(desc(ledgerUnlocks.createdAt)).limit(1);
    expect(grant!.expiresAt.getTime() - grant!.createdAt.getTime()).toBe(10 * 60 * 1000);
    const status = await getLedgerStatus(await ctxFor(owner));
    expect(status).toMatchObject({ available: true, hasPin: true, view: "internal" });
    expect(status.secondsLeft).toBeGreaterThan(590);
  });

  it("is revoked once another store is requested, not by organization pages or other sessions", async () => {
    // Overview and settings requests have no store.
    expect(await viewOf(owner, null)).toBe("authorized");
    expect(await viewOf(await signedIn(owner.userId), "second")).toBe("authorized");
    expect(await viewOf(owner)).toBe("internal");

    expect(await viewOf(owner, "second")).toBe("authorized");
    expect(await viewOf(owner)).toBe("authorized");
    const [grant] = await getDb().select().from(ledgerUnlocks).orderBy(desc(ledgerUnlocks.createdAt)).limit(1);
    expect(grant!.revokedAt).toBeInstanceOf(Date);
    const audit = await getDb().select().from(auditLogs).where(eq(auditLogs.entityId, grant!.id));
    expect(audit.map((r) => r.action).sort()).toEqual(["ledger.lock", "ledger.unlock"]);
  });

  it("binds an overview grant to the overview only, and a new unlock ends the previous one", async () => {
    await unlock(owner, { storeCode: null, view: "consolidated" });
    expect(await viewOf(owner, null)).toBe("consolidated");
    // A store request ends the overview grant.
    expect(await viewOf(owner)).toBe("authorized");
    expect(await viewOf(owner, null)).toBe("authorized");

    await unlock(owner, { storeCode: null });
    await unlock(owner);
    expect(await viewOf(owner, null)).toBe("authorized");
    expect(await viewOf(owner)).toBe("internal");
  });

  it("switches the view without extending the expiry", async () => {
    const before = await getDb().select().from(ledgerUnlocks).orderBy(desc(ledgerUnlocks.createdAt)).limit(1);
    expect((await switchLedgerView(await ctxFor(owner), { view: "consolidated" })).view).toBe("consolidated");
    const after = await getDb().select().from(ledgerUnlocks).where(eq(ledgerUnlocks.id, before[0]!.id));
    expect(after[0]!.expiresAt).toEqual(before[0]!.expiresAt);
    await expect(switchLedgerView(await ctxFor(owner, "second"), { view: "internal" })).rejects.toEqual(
      failed("FORBIDDEN"),
    );
  });

  it("expires", async () => {
    await getDb()
      .update(ledgerUnlocks)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(ledgerUnlocks.sessionId, owner.sessionId));
    expect(await viewOf(owner)).toBe("authorized");
    await expect(switchLedgerView(await ctxFor(owner), { view: "internal" })).rejects.toEqual(failed("FORBIDDEN"));
  });

  it("ends on Lock now and on logout", async () => {
    await lockLedger(await ctxFor(owner));
    expect(await viewOf(owner)).toBe("authorized");

    const session = await signedIn(owner.userId);
    await unlock(session);
    await getDb().delete(authSessions).where(eq(authSessions.id, session.sessionId));
    expect(await resolveEntryView({ db: getDb(), ...session, orgId: org.orgId, storeId: org.storeId })).toBe(
      "authorized",
    );
  });

  it("needs a fresh unlock after the entitlement is turned off and on again", async () => {
    await enable(false);
    expect(await viewOf(owner)).toBe("authorized");
    await enable(true);
    expect(await viewOf(owner)).toBe("authorized");
    await unlock(owner);
    expect(await viewOf(owner)).toBe("internal");
  });

  it("ends when the password row changes", async () => {
    // A change alone, without the session revocation that normally comes with it.
    await getDb().update(authAccounts).set({ providerId: "credential" }).where(eq(authAccounts.userId, owner.userId));
    expect(await viewOf(owner)).toBe("authorized");
  });

  it("ends when the password is set, which also ends the session", async () => {
    const session = await signedIn(owner.userId);
    await unlock(session);
    await getAuth().setPassword(getDb(), owner.userId, PASSWORD);
    const rows = await getDb().select().from(ledgerUnlocks).where(eq(ledgerUnlocks.sessionId, session.sessionId));
    expect(rows).toHaveLength(0);
    owner = await signedIn(owner.userId);
  });

  it("ends when the PIN changes or the super admin clears it", async () => {
    await setOwnerPin(await ctxFor(owner), pinInput(PIN, PIN));
    expect(await viewOf(owner)).toBe("authorized");

    await unlock(owner);
    await expect(clearOwnerPin(userContext(owner.userId), org.orgId, owner.userId)).rejects.toEqual(
      failed("FORBIDDEN"),
    );
    expect(await viewOf(owner)).toBe("internal");
    await clearOwnerPin(platformActor(admin, org.orgId), org.orgId, owner.userId);
    expect(await viewOf(owner)).toBe("authorized");
    await expect(unlock(owner)).rejects.toEqual(failed("FORBIDDEN"));
    await setOwnerPin(await ctxFor(owner), pinInput(PIN));
    expect((await unlock(owner)).view).toBe("internal");
  });

  it("ends when the membership changes", async () => {
    const second = await addMemberSignedIn(`owner-${newId()}@example.com`, "owner");
    await setOwnerPin(await ctxFor(second), pinInput(PIN));
    await unlock(second);
    const access = { membershipId: second.membershipId, allStores: true, storeIds: [] };
    await updateMember(org.ctx, memberUpdateSchema.parse({ ...access, role: "admin" }));
    expect(await viewOf(second)).toBe("authorized");
    await updateMember(org.ctx, memberUpdateSchema.parse({ ...access, role: "owner" }));
    expect(await viewOf(second)).toBe("authorized");

    await unlock(second);
    const status = { membershipId: second.membershipId };
    await setMemberStatus(org.ctx, memberStatusSchema.parse({ ...status, status: "disabled" }));
    await setMemberStatus(org.ctx, memberStatusSchema.parse({ ...status, status: "active" }));
    expect(await viewOf(second)).toBe("authorized");
    const [membership] = await getDb().select().from(memberships).where(eq(memberships.id, second.membershipId));
    expect(membership!.status).toBe("active");
  });
});

describe("actions", () => {
  beforeAll(() => enable(true));

  it("binds to the store of the tenant and refuses non-owners", async () => {
    current.userId = owner.userId;
    current.sessionId = owner.sessionId;
    const store = { orgSlug: org.orgSlug, storeCode: "second" };
    expect(await unlockLedgerAction(store, { pin: PIN, view: "consolidated" })).toMatchObject({
      ok: true,
      data: { view: "consolidated" },
    });
    expect(await getLedgerStatusAction(store)).toMatchObject({ ok: true, data: { view: "consolidated" } });
    expect(await getLedgerStatusAction({ orgSlug: org.orgSlug })).toMatchObject({
      ok: true,
      data: { view: "authorized" },
    });
    expect(await lockLedgerAction(store)).toMatchObject({ ok: true });
    expect(await viewOf(owner, "second")).toBe("authorized");

    const orgAdmin = await addMemberSignedIn(`admin-${newId()}@example.com`, "admin");
    current.userId = orgAdmin.userId;
    current.sessionId = orgAdmin.sessionId;
    expect(await unlockLedgerAction(store, { pin: PIN, view: "internal" })).toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
    current.userId = null;
    expect(await getLedgerStatusAction(store)).toMatchObject({ ok: false, error: { code: "UNAUTHENTICATED" } });
  });
});

describe("throttling and audit", () => {
  beforeAll(() => enable(true));

  it("allows five PIN attempts per 15 minutes, also in parallel, then refuses the right PIN", async () => {
    const target = await addMemberSignedIn("owner-throttle@example.com", "owner");
    await setOwnerPin(await ctxFor(target), pinInput(PIN));
    const ctx = await ctxFor(target);
    const attempts = await Promise.allSettled(
      Array.from({ length: 8 }, () => unlockLedger(ctx, { pin: "111222", view: "internal" })),
    );
    const codes = attempts.map((a) => (a.status === "rejected" ? (a.reason as { code: string }).code : "ok"));
    expect(codes.filter((c) => c === "FORBIDDEN")).toHaveLength(5);
    expect(codes.filter((c) => c === "LIMIT_REACHED")).toHaveLength(3);
    await expect(unlock(target)).rejects.toEqual(failed("LIMIT_REACHED"));
    expect(await viewOf(target)).toBe("authorized");
    // The limit is per owner; clearing the PIN also clears it.
    expect((await unlock(owner)).view).toBe("internal");
    await clearOwnerPin(platformActor(admin, org.orgId), org.orgId, target.userId);
    await setOwnerPin(await ctxFor(target), pinInput(PIN));
    expect((await unlock(target)).view).toBe("internal");
  });

  it("audits setup, unlock, failure, lock and reset without any PIN or hash", async () => {
    const rows = await getDb().select().from(auditLogs).where(eq(auditLogs.orgId, org.orgId));
    const actions = new Set(rows.map((r) => r.action));
    for (const action of [
      "owner_pin.set",
      "owner_pin.change",
      "owner_pin.clear",
      "owner_pin.failed",
      "ledger.unlock",
      "ledger.unlock_failed",
      "ledger.view_change",
      "ledger.lock",
    ]) {
      expect(actions, action).toContain(action);
    }
    const text = JSON.stringify(rows);
    expect(text).not.toContain(PIN);
    expect(text).not.toContain("730164");
    const hashes = await getDb()
      .select({ hash: ownerPins.pinHash })
      .from(ownerPins)
      .where(and(eq(ownerPins.orgId, org.orgId), eq(ownerPins.userId, owner.userId)));
    expect(text).not.toContain(hashes[0]!.hash);
  });
});
