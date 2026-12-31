// Proves the Better Auth mapping onto rsl_* tables (ADR-0005) against a real database.
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { getAuth } from "@/core/auth/provider";
import { consumeRateLimit } from "@/core/auth/rate-limit";
import { authSessions, users } from "@/core/auth/schema";
import { getDb } from "@/core/db";
import { truncateRsl } from "../../../../tests/integration/test-db";

const jar = new Map<string, string>();
const nextHeaders = () => ({
  cookies: async () => ({ set: (name: string, value: string) => jar.set(name, value) }),
  headers: async () => new Headers(),
});
// Better Auth imports "next/headers.js"; our code imports "next/headers".
vi.mock("next/headers", () => nextHeaders());
vi.mock("next/headers.js", () => nextHeaders());

// Like Next's cookie store, the mock URL-encodes values.
const cookieHeaders = () =>
  new Headers({ cookie: [...jar].map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("; ") });
const PASSWORD = "correct-horse-battery";

describe("Better Auth provider", () => {
  let userId: string;

  beforeAll(async () => {
    await truncateRsl();
    const user = { name: "Asha", email: "Asha@Example.com", password: PASSWORD };
    ({ id: userId } = await getAuth().createUser(getDb(), user));
  });

  it("creates lowercase, UUID v7 users and rejects duplicates", async () => {
    const [user] = await getDb().select().from(users).where(eq(users.id, userId));
    expect(user).toMatchObject({ email: "asha@example.com", status: "active", platformRole: null });
    expect(userId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/);
    await expect(
      getAuth().createUser(getDb(), { name: "X", email: "asha@example.com", password: PASSWORD }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("signs in with a session cookie and reads the session back", async () => {
    await expect(
      getAuth().signInWithPassword({ email: "asha@example.com", password: "wrong-password-1" }, new Headers()),
    ).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    await getAuth().signInWithPassword({ email: "asha@example.com", password: PASSWORD }, new Headers());
    const session = await getAuth().getSession(cookieHeaders());
    expect(session).toMatchObject({ userId, email: "asha@example.com", platformRole: null });
    expect(session?.sessionId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/);
    const [user] = await getDb().select().from(users).where(eq(users.id, userId));
    expect(user?.lastLoginAt).toBeInstanceOf(Date);
  });

  it("changes the password and keeps only the current session", async () => {
    await getAuth().changePassword({ currentPassword: PASSWORD, newPassword: `${PASSWORD}-2` }, cookieHeaders());
    expect(await getAuth().verifyPassword(userId, `${PASSWORD}-2`)).toBe(true);
    expect(await getAuth().verifyPassword(userId, PASSWORD)).toBe(false);
    expect(await getDb().select().from(authSessions)).toHaveLength(1);
  });

  it("revokes sessions when an administrator sets a password, and blocks disabled users", async () => {
    await getAuth().setPassword(getDb(), userId, PASSWORD);
    expect(await getAuth().getSession(cookieHeaders())).toBeNull();
    await getDb().update(users).set({ status: "disabled" }).where(eq(users.id, userId));
    await expect(
      getAuth().signInWithPassword({ email: "asha@example.com", password: PASSWORD }, new Headers()),
    ).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    expect(await getDb().select().from(authSessions)).toHaveLength(0);
  });

  it("serves only the session and sign-out HTTP endpoints", async () => {
    const request = new Request("http://localhost:3000/api/auth/sign-up/email", { method: "POST" });
    expect((await getAuth().handler(request)).status).toBe(404);
  });
});

describe("consumeRateLimit", () => {
  it("blocks the sixth attempt inside the window", async () => {
    const results = [];
    for (let i = 0; i < 6; i++) {
      results.push(await consumeRateLimit(getDb(), "rsl:test", { max: 5, windowSeconds: 900 }));
    }
    expect(results.map((r) => r.allowed)).toEqual([true, true, true, true, true, false]);
    expect(results[5]!.retryAfterSeconds).toBeGreaterThan(890);
  });
});
