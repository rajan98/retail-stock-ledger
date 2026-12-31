import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { seedSystem } from "../../db/seeds/system";

/** Runs the idempotent system seed as rsl_migrator (or any role that may write every rsl table). */
export async function runSystemSeed(url: string): Promise<void> {
  const client = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  try {
    await drizzle(client).transaction(seedSystem);
  } finally {
    await client.end();
  }
}
