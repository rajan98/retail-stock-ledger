// Test database access for integration tests, with the safety guard of docs/spec/08-testing-and-quality.md §5.
import postgres from "postgres";
import { runSystemSeed } from "../../scripts/lib/seed";

export type TestDbConfig = {
  /** Runtime role rsl_app. */
  appUrl: string;
  /** Role rsl_migrator: migrations, probes and truncation. */
  migratorUrl: string;
};

type Env = Record<string, string | undefined>;

/**
 * Identifies the database behind a URL regardless of role and pooler: the Supabase project ref
 * (`user.<ref>` or `db.<ref>.supabase.co`), otherwise host and port, plus the database name.
 */
function databaseKey(name: string, url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    // The URL holds a password, so it is never echoed.
    throw new Error(`${name} is not a valid connection URL (URL-encode special characters in the password)`);
  }
  const projectRef =
    /^db\.([a-z0-9]+)\.supabase\.co$/.exec(parsed.hostname)?.[1] ?? decodeURIComponent(parsed.username).split(".")[1];
  const host = parsed.hostname === "127.0.0.1" ? "localhost" : parsed.hostname;
  const server = projectRef ?? `${host}:${parsed.port || "5432"}`;
  return `${server}${parsed.pathname}`;
}

/** An explicitly configured test database, or null to use the embedded one. Throws if using it would be unsafe. */
export function readExternalTestDb(env: Env): TestDbConfig | null {
  const appUrl = env.DATABASE_URL_TEST;
  const migratorUrl = env.DIRECT_DATABASE_URL_TEST;
  if (!appUrl && !migratorUrl) return null;
  if (!appUrl || !migratorUrl) {
    throw new Error("Set both DATABASE_URL_TEST (role rsl_app) and DIRECT_DATABASE_URL_TEST (role rsl_migrator)");
  }

  const inCi = Boolean(env.CI) && env.CI !== "false";
  if (env.APP_ENV === "staging" || env.APP_ENV === "production" || (env.APP_ENV !== "local" && !inCi)) {
    throw new Error("Integration tests run only with APP_ENV=local or in CI (they TRUNCATE tables)");
  }

  if (env.RSL_ALLOW_SHARED_TEST_DB !== "true") {
    const inUse = (["DATABASE_URL", "DIRECT_DATABASE_URL"] as const).flatMap((name) => {
      const url = env[name];
      return url ? [databaseKey(name, url)] : [];
    });
    const shared =
      inUse.includes(databaseKey("DATABASE_URL_TEST", appUrl)) ||
      inUse.includes(databaseKey("DIRECT_DATABASE_URL_TEST", migratorUrl));
    if (shared) {
      throw new Error(
        "The test database is the same as DATABASE_URL / DIRECT_DATABASE_URL and its tables would be TRUNCATED. " +
          "Unset DATABASE_URL_TEST to use the embedded database, or set RSL_ALLOW_SHARED_TEST_DB=true.",
      );
    }
  }

  return { appUrl, migratorUrl };
}

/** The test database of this run (set by tests/integration/setup-env.ts). */
export function getTestDbConfig(): TestDbConfig {
  const appUrl = process.env.DATABASE_URL_TEST;
  const migratorUrl = process.env.DIRECT_DATABASE_URL_TEST;
  if (!appUrl || !migratorUrl) throw new Error("getTestDbConfig() is only available inside integration tests");
  return { appUrl, migratorUrl };
}

/** A single-connection client for tests. Call `end()` when done. */
export function connectTestDb(url: string): postgres.Sql {
  return postgres(url, { max: 1, prepare: false, onnotice: () => {} });
}

/** Empties every table in schema rsl except the migration journal. */
export async function truncateRsl(): Promise<void> {
  const sql = connectTestDb(getTestDbConfig().migratorUrl);
  try {
    const tables = await sql<{ tablename: string }[]>`
      select tablename from pg_tables where schemaname = 'rsl' and tablename <> 'rsl_drizzle_migrations'`;
    if (tables.length === 0) return;
    const list = tables.map((t) => `rsl."${t.tablename.replaceAll('"', '""')}"`).join(", ");
    await sql.unsafe(`truncate table ${list} restart identity cascade`);
  } finally {
    await sql.end();
  }
  // System data (units) is part of every database.
  await runSystemSeed(getTestDbConfig().migratorUrl);
}
