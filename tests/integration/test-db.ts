// Test database access for integration tests, with the safety guard of docs/spec/08-testing-and-quality.md §5.
import { config } from "dotenv";
import postgres from "postgres";

export type TestDbConfig = {
  /** Runtime role rsl_app. */
  appUrl: string;
  /** Role rsl_migrator: migrations, probes and truncation. */
  migratorUrl: string;
};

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

/** Loads .env.local and returns the test database URLs, or throws if using them would be unsafe. */
export function getTestDbConfig(): TestDbConfig {
  config({ path: ".env.local", quiet: true });
  const env = process.env;

  const inCi = Boolean(env.CI) && env.CI !== "false";
  if (env.APP_ENV === "staging" || env.APP_ENV === "production" || (env.APP_ENV !== "local" && !inCi)) {
    throw new Error("Integration tests run only with APP_ENV=local or in CI (they TRUNCATE tables)");
  }

  // With one shared database (RSL_ALLOW_SHARED_TEST_DB=true) the app URLs double as test URLs.
  const sharedAllowed = env.RSL_ALLOW_SHARED_TEST_DB === "true";
  const appUrl = env.DATABASE_URL_TEST || (sharedAllowed ? env.DATABASE_URL : undefined);
  const migratorUrl = env.DIRECT_DATABASE_URL_TEST || (sharedAllowed ? env.DIRECT_DATABASE_URL : undefined);
  if (!appUrl || !migratorUrl) {
    throw new Error(
      "Integration tests need DATABASE_URL_TEST (role rsl_app) and DIRECT_DATABASE_URL_TEST (role rsl_migrator), " +
        "or RSL_ALLOW_SHARED_TEST_DB=true to use DATABASE_URL and DIRECT_DATABASE_URL. " +
        "See .env.example. Unit tests only: pnpm test --project unit",
    );
  }

  if (!sharedAllowed) {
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
          "Use a separate database, or set RSL_ALLOW_SHARED_TEST_DB=true.",
      );
    }
  }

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
}
