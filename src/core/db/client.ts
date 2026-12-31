import "server-only";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { cache } from "react";
import { getEnv } from "@/core/env";
import { AppError } from "@/core/errors";
import { getPlatformBindings } from "@/core/runtime";

export type Db = PostgresJsDatabase<Record<string, never>>;

// Clients are never closed explicitly: idle connections are released after this many seconds (Node).
const IDLE_TIMEOUT_SECONDS = 5;
const POOL_OPTIONS = { max: 5, idle_timeout: IDLE_TIMEOUT_SECONDS } as const;

function createSqlClient(): postgres.Sql {
  const env = getEnv();

  if (env.DB_CONNECTION_MODE === "hyperdrive") {
    const url = getPlatformBindings().HYPERDRIVE?.connectionString;
    if (!url) throw new AppError("INTERNAL", "The HYPERDRIVE binding is missing (DB_CONNECTION_MODE=hyperdrive)");
    return postgres(url, { ...POOL_OPTIONS, fetch_types: false });
  }

  if (!env.DATABASE_URL) throw new AppError("INTERNAL", "DATABASE_URL is not set");
  // Transaction-mode poolers (Supavisor, PgBouncer) do not support prepared statements.
  return postgres(env.DATABASE_URL, { ...POOL_OPTIONS, prepare: env.DB_CONNECTION_MODE !== "pooled" });
}

/**
 * Drizzle instance for the current request. Never keep it at module scope.
 * React `cache()` reuses it only while rendering Server Components; in server actions and route handlers every
 * call creates a new client, so call it once per request and pass the instance on (`ctx.db`).
 */
export const getDb = cache((): Db => drizzle(createSqlClient()));
