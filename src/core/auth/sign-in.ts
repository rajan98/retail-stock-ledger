import "server-only";
import { eq } from "drizzle-orm";
import { recordAudit } from "@/core/audit";
import { getAuth } from "@/core/auth/provider";
import { consumeRateLimit, resetRateLimit, type RateLimit } from "@/core/auth/rate-limit";
import { users } from "@/core/auth/schema";
import { signInSchema } from "@/core/auth/validators";
import { getRequestInfo } from "@/core/context";
import { getDb } from "@/core/db";
import { AppError } from "@/core/errors";

export const PASSWORD_ATTEMPT_LIMIT: RateLimit = { max: 5, windowSeconds: 15 * 60 };

/** Counts one password attempt for `key`; throws `LIMIT_REACHED` once the window is used up. */
export async function consumePasswordAttempt(key: string): Promise<void> {
  const { allowed, retryAfterSeconds } = await consumeRateLimit(getDb(), key, PASSWORD_ATTEMPT_LIMIT);
  if (allowed) return;
  const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  throw new AppError(
    "LIMIT_REACHED",
    `Too many attempts. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`,
    { details: { retryAfterSeconds } },
  );
}

/**
 * Signs an anonymous request in: validation, rate limit per IP and email, session cookie and audit row.
 * Throws `UNAUTHENTICATED` with the same message for any wrong credential or disabled user.
 */
export async function signIn(input: unknown, requestHeaders: Headers): Promise<void> {
  const { email, password } = signInSchema.parse(input);
  const db = getDb();
  const request = getRequestInfo(requestHeaders);
  const key = `rsl:sign-in:${request.ip}:${email}`;
  await consumePasswordAttempt(key);

  let userId: string;
  try {
    ({ userId } = await getAuth().signInWithPassword({ email, password }, requestHeaders));
  } catch (error) {
    if (error instanceof AppError && error.code === "UNAUTHENTICATED") {
      const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
      await recordAudit(
        db,
        { ...request, userId: null },
        { action: "user.login_failed", entityType: "user", entityId: user?.id, summary: `Failed sign-in for ${email}` },
      );
    }
    throw error;
  }

  await resetRateLimit(db, key);
  await recordAudit(
    db,
    { ...request, userId },
    { action: "user.login", entityType: "user", entityId: userId, summary: `${email} signed in` },
  );
}
