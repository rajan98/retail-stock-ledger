import { fileURLToPath } from "node:url";
import { readMigrationFiles } from "drizzle-orm/migrator";
import postgres from "postgres";

const MIGRATIONS_FOLDER = fileURLToPath(new URL("../../db/migrations", import.meta.url));

/**
 * Applies pending migrations from db/migrations in one transaction and returns how many were applied.
 *
 * Replaces `drizzle-kit migrate` / drizzle's `migrate()`: both run `CREATE SCHEMA IF NOT EXISTS`, which
 * Postgres rejects for rsl_migrator (no CREATE on the database). The journal table and the "newer than the
 * last applied" rule are the same as drizzle's.
 */
export async function runMigrations(migratorUrl: string): Promise<number> {
  const migrations = readMigrationFiles({ migrationsFolder: MIGRATIONS_FOLDER });
  const client = postgres(migratorUrl, { max: 1, prepare: false, onnotice: () => {} });

  try {
    return await client.begin(async (tx) => {
      // Concurrent runs (CI, two developers) wait here; the lock ends with the transaction.
      await tx.unsafe("select pg_advisory_xact_lock(hashtext('rsl_drizzle_migrations'))");
      await tx.unsafe(
        "create table if not exists rsl.rsl_drizzle_migrations (id serial primary key, hash text not null, created_at bigint)",
      );
      // Default privileges give rsl_app DML on new tables; the journal is for the migrator only.
      await tx.unsafe("revoke insert, update, delete on rsl.rsl_drizzle_migrations from rsl_app");
      const [last] = await tx.unsafe<{ created_at: string }[]>(
        "select created_at from rsl.rsl_drizzle_migrations order by created_at desc limit 1",
      );

      const pending = migrations.filter((m) => !last || Number(last.created_at) < m.folderMillis);
      for (const migration of pending) {
        for (const statement of migration.sql) {
          if (statement.trim()) await tx.unsafe(statement);
        }
        await tx.unsafe("insert into rsl.rsl_drizzle_migrations (hash, created_at) values ($1, $2)", [
          migration.hash,
          migration.folderMillis,
        ]);
      }
      return pending.length;
    });
  } finally {
    await client.end();
  }
}
