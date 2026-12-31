import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { auditLogs } from "@/core/audit/schema";
import { changePasswordAction, signOutAction } from "@/core/auth/actions";
import { getAuth } from "@/core/auth/provider";
import { authRateLimits, authSessions, users } from "@/core/auth/schema";
import { signIn } from "@/core/auth/sign-in";
import { getDb } from "@/core/db";
import { upsertSuperAdmin } from "../../../../scripts/lib/super-admin";
import { truncateRsl } from "../../../../tests/integration/test-db";

// Hoisted with the mocks, because the imported actions load "next/headers" immediately.
const { jar, requestHeaders, nextHeaders } = vi.hoisted(() => {
  const jar = new Map<string, string>();
  // Like Next's cookie store, the mock URL-encodes values.
  const requestHeaders = () =>
    new Headers({
      "x-forwarded-for": "203.0.113.7",
      cookie: [...jar].map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("; "),
    });
  const nextHeaders = () => ({
    cookies: async () => ({ set: (name: string, value: string) => jar.set(name, value) }),
    headers: async () => requestHeaders(),
  });
  return { jar, requestHeaders, nextHeaders };
});
// Better Auth imports "next/headers.js"; our code imports "next/headers".
vi.mock("next/headers", () => nextHeaders());
vi.mock("next/headers.js", () => nextHeaders());

const EMAIL = "ravi@example.com";
const PASSWORD = "correct-horse-battery";
const WRONG = "wrong-password-1";

const attempt = (password: string, headers = requestHeaders()) => signIn({ email: EMAIL, password }, headers);
const auditRows = (action: string) => getDb().select().from(auditLogs).where(eq(auditLogs.action, action));
const rateLimitRows = () =>
  getDb()
    .select()
    .from(authRateLimits)
    .where(eq(authRateLimits.key, `rsl:sign-in:203.0.113.7:${EMAIL}`));

let userId: string;

beforeAll(async () => {
  await truncateRsl();
  ({ id: userId } = await getAuth().createUser(getDb(), { name: "Ravi", email: EMAIL, password: PASSWORD }));
});

describe("signIn", () => {
  beforeEach(async () => {
    jar.clear();
    await getDb().delete(authRateLimits);
  });

  it("signs in with a normalized email and audits it", async () => {
    await signIn({ email: "  Ravi@Example.com ", password: PASSWORD }, requestHeaders());
    expect(await getAuth().getSession(requestHeaders())).toMatchObject({ userId });
    expect(await auditRows("user.login")).toMatchObject([{ actorUserId: userId, entityId: userId, ip: "203.0.113.7" }]);
  });

  it("audits a failed sign-in without the password and with a generic message", async () => {
    await expect(attempt(WRONG)).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
      message: "Wrong email or password.",
    });
    await expect(signIn({ email: "nobody@example.com", password: WRONG }, requestHeaders())).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
      message: "Wrong email or password.",
    });
    const rows = await auditRows("user.login_failed");
    expect(rows).toMatchObject([
      { actorUserId: null, entityId: userId },
      { actorUserId: null, entityId: null },
    ]);
    expect(JSON.stringify(rows)).not.toContain(WRONG);
  });

  it("blocks the sixth attempt, even with the right password, and says when to retry", async () => {
    for (let i = 0; i < 5; i++) await expect(attempt(WRONG)).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    await expect(attempt(PASSWORD)).rejects.toMatchObject({
      code: "LIMIT_REACHED",
      message: "Too many attempts. Try again in 15 minutes.",
    });
    // The limit is per IP and email.
    await expect(attempt(PASSWORD, new Headers({ "x-forwarded-for": "198.51.100.1" }))).resolves.toBeUndefined();
  });

  it("resets the counter after a successful sign-in", async () => {
    for (let i = 0; i < 4; i++) await expect(attempt(WRONG)).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    await attempt(PASSWORD);
    expect(await rateLimitRows()).toHaveLength(0);
    for (let i = 0; i < 5; i++) await expect(attempt(WRONG)).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  });
});

describe("changePasswordAction", () => {
  it("needs the current password, keeps one session and audits the change", async () => {
    jar.clear();
    await getDb().delete(authRateLimits);
    await attempt(PASSWORD);
    const next = `${PASSWORD}-2`;

    const wrong = await changePasswordAction({ currentPassword: WRONG, newPassword: next, confirmPassword: next });
    expect(wrong).toMatchObject({ ok: false, error: { code: "VALIDATION" } });

    const result = await changePasswordAction({ currentPassword: PASSWORD, newPassword: next, confirmPassword: next });
    expect(result).toEqual({ ok: true, data: null });
    expect(await getAuth().verifyPassword(userId, next)).toBe(true);
    expect(await getDb().select().from(authSessions).where(eq(authSessions.userId, userId))).toHaveLength(1);
    expect(await getAuth().getSession(requestHeaders())).toMatchObject({ userId });
    expect(await auditRows("user.change_password")).toMatchObject([{ actorUserId: userId }]);
  });
});

describe("signOutAction", () => {
  it("ends the session and audits it", async () => {
    jar.clear();
    await getDb().delete(authRateLimits);
    await attempt(`${PASSWORD}-2`);
    expect(await getAuth().getSession(requestHeaders())).toMatchObject({ userId });

    await expect(signOutAction()).rejects.toThrow("NEXT_REDIRECT");
    expect(await getAuth().getSession(requestHeaders())).toBeNull();
    expect(await auditRows("user.logout")).toMatchObject([{ actorUserId: userId, entityId: userId, orgId: null }]);
  });
});

describe("upsertSuperAdmin", () => {
  const email = "owner@example.com";
  const row = () => getDb().select().from(users).where(eq(users.email, email));

  it("creates a super admin, then re-activates it and resets the password", async () => {
    const first = await upsertSuperAdmin({ email: "Owner@example.com", password: PASSWORD });
    expect(first.created).toBe(true);
    await getDb().update(users).set({ status: "disabled", platformRole: null }).where(eq(users.id, first.userId));

    const second = await upsertSuperAdmin({ email, password: `${PASSWORD}-new` });
    expect(second).toEqual({ userId: first.userId, created: false });
    expect(await row()).toMatchObject([{ name: "Super Admin", platformRole: "super_admin", status: "active" }]);
    expect(await getAuth().verifyPassword(first.userId, `${PASSWORD}-new`)).toBe(true);
    expect(await auditRows("user.create_super_admin")).toHaveLength(1);
    expect(await auditRows("user.promote_super_admin")).toHaveLength(1);
  });

  it("rejects a weak password", async () => {
    await expect(upsertSuperAdmin({ email: "x@example.com", password: "short" })).rejects.toThrow();
  });
});
