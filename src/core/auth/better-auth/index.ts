import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { and, eq } from "drizzle-orm";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "@/core/auth/password";
import type { AuthProvider, AuthSession, NewAuthUser } from "@/core/auth/provider";
import { authAccounts, authRateLimits, authSessions, authVerifications, users } from "@/core/auth/schema";
import { getDb, type Db, type Tx } from "@/core/db";
import { getEnv } from "@/core/env";
import { AppError } from "@/core/errors";
import { newId } from "@/core/ids";

const THIRTY_DAYS = 60 * 60 * 24 * 30;
// Everything else (sign-in, sign-up, password and account endpoints) goes through our server actions.
const HTTP_ENDPOINTS = new Set(["/api/auth/get-session", "/api/auth/sign-out"]);

function createBetterAuth(db: Db) {
  const env = getEnv();
  return betterAuth({
    appName: "Retail Stock Ledger",
    baseURL: env.NEXT_PUBLIC_SITE_URL,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [env.NEXT_PUBLIC_SITE_URL],
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: {
        user: users,
        session: authSessions,
        account: authAccounts,
        verification: authVerifications,
        rateLimit: authRateLimits,
      },
    }),
    user: {
      additionalFields: {
        platformRole: { type: "string", required: false, input: false },
        status: { type: "string", required: false, input: false, defaultValue: "active" },
        lastLoginAt: { type: "date", required: false, input: false },
      },
    },
    session: { expiresIn: THIRTY_DAYS, updateAge: 60 * 60 * 24 },
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      maxPasswordLength: MAX_PASSWORD_LENGTH,
    },
    rateLimit: { enabled: true, storage: "database" },
    advanced: { cookiePrefix: "rsl", database: { generateId: () => newId() } },
    databaseHooks: {
      session: {
        create: {
          before: async (session) => {
            const [user] = await db.select({ status: users.status }).from(users).where(eq(users.id, session.userId));
            if (user?.status !== "active") return false;
          },
          after: async (session) => {
            await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, session.userId));
          },
        },
      },
    },
    plugins: [nextCookies()],
  });
}

const credentialOf = (userId: string) =>
  and(eq(authAccounts.userId, userId), eq(authAccounts.providerId, "credential"));

export function createBetterAuthProvider(): AuthProvider {
  const auth = createBetterAuth(getDb());
  const hashPassword = async (password: string) => (await auth.$context).password.hash(password);

  async function revokeSessions(db: Db | Tx, userId: string): Promise<void> {
    await db.delete(authSessions).where(eq(authSessions.userId, userId));
  }

  return {
    async getSession(headers): Promise<AuthSession | null> {
      const result = await auth.api.getSession({ headers });
      if (!result || result.user.status !== "active") return null;
      const { session, user } = result;
      return {
        sessionId: session.id,
        userId: user.id,
        email: user.email,
        name: user.name,
        platformRole: user.platformRole === "super_admin" ? "super_admin" : null,
        expiresAt: session.expiresAt,
      };
    },

    async signInWithPassword(input, headers) {
      try {
        const result = await auth.api.signInEmail({ body: input, headers });
        return { userId: result.user.id };
      } catch (error) {
        if (error instanceof APIError) throw new AppError("UNAUTHENTICATED", "Wrong email or password.");
        throw error;
      }
    },

    async signOut(headers) {
      await auth.api.signOut({ headers });
    },

    async createUser(db, user: NewAuthUser) {
      const email = user.email.trim().toLowerCase();
      const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
      if (existing) throw new AppError("CONFLICT", "A user with this email already exists.");
      const id = newId();
      await db
        .insert(users)
        .values({ id, name: user.name, email, emailVerified: true, platformRole: user.platformRole ?? null });
      await db
        .insert(authAccounts)
        .values({ userId: id, accountId: id, providerId: "credential", password: await hashPassword(user.password) });
      return { id };
    },

    async setPassword(db, userId, password) {
      const hash = await hashPassword(password);
      const updated = await db
        .update(authAccounts)
        .set({ password: hash })
        .where(credentialOf(userId))
        .returning({ id: authAccounts.id });
      if (updated.length === 0) {
        await db.insert(authAccounts).values({ userId, accountId: userId, providerId: "credential", password: hash });
      }
      await revokeSessions(db, userId);
    },

    async verifyPassword(userId, password) {
      const [account] = await getDb()
        .select({ password: authAccounts.password })
        .from(authAccounts)
        .where(credentialOf(userId));
      if (!account?.password) return false;
      return (await auth.$context).password.verify({ hash: account.password, password });
    },

    async changePassword(input, headers) {
      try {
        await auth.api.changePassword({ body: { ...input, revokeOtherSessions: true }, headers });
      } catch (error) {
        if (error instanceof APIError) throw new AppError("VALIDATION", "The current password is wrong.");
        throw error;
      }
    },

    revokeSessions,

    async handler(request) {
      if (!HTTP_ENDPOINTS.has(new URL(request.url).pathname)) return new Response("Not found", { status: 404 });
      return auth.handler(request);
    },
  };
}
