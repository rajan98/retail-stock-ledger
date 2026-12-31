import "server-only";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { getEnv } from "@/core/env";

export type Db = PostgresJsDatabase<Record<string, never>>;

// Kept on globalThis so one server instance (and dev hot reloads) reuses its connections.
const globalForDb = globalThis as unknown as { rslDb?: Db };

function createDb(): Db {
  // Supabase's transaction pooler cannot use prepared statements and hangs on pipelined queries.
  const sql = postgres(getEnv().DATABASE_URL, { prepare: false, max: 5, max_pipeline: 1, idle_timeout: 20 });
  return drizzle(sql);
}

/** Drizzle instance shared by the server instance, created on first use (never at import time). */
export function getDb(): Db {
  return (globalForDb.rslDb ??= createDb());
}
