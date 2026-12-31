import "server-only";
import { eq, sql } from "drizzle-orm";
import { authRateLimits } from "@/core/auth/schema";
import type { Db, Tx } from "@/core/db";

export type RateLimit = { max: number; windowSeconds: number };

/** Counts one attempt for `key` in a fixed window starting at the first attempt. Atomic across instances. */
export async function consumeRateLimit(
  db: Db | Tx,
  key: string,
  { max, windowSeconds }: RateLimit,
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const now = Date.now();
  const expiredBefore = now - windowSeconds * 1000;
  const expired = sql`${authRateLimits.lastRequest} <= ${expiredBefore}`;
  const [row] = await db
    .insert(authRateLimits)
    .values({ key, count: 1, lastRequest: now })
    .onConflictDoUpdate({
      target: authRateLimits.key,
      set: {
        count: sql`case when ${expired} then 1 else ${authRateLimits.count} + 1 end`,
        lastRequest: sql`case when ${expired} then ${now}::bigint else ${authRateLimits.lastRequest} end`,
      },
    })
    .returning();
  const retryAfterSeconds = Math.ceil((row!.lastRequest + windowSeconds * 1000 - now) / 1000);
  return { allowed: row!.count <= max, retryAfterSeconds };
}

export async function resetRateLimit(db: Db | Tx, key: string): Promise<void> {
  await db.delete(authRateLimits).where(eq(authRateLimits.key, key));
}
