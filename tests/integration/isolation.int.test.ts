// Golden rule 2: RSL lives only in schema rsl, and the runtime role can touch nothing else.
// Needs db/bootstrap/00_rsl_bootstrap.sql on the test database (dev_isolation_fixture.sql too on a throwaway one).
import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connectTestDb, getTestDbConfig } from "./test-db";

const PERMISSION_DENIED = { code: "42501" };

let app: postgres.Sql;
let migrator: postgres.Sql;

/** Runs a statement as rsl_app and always rolls back, so a wrongly permitted one leaves no trace. */
function attemptAsApp(statement: string): Promise<unknown> {
  return app.begin(async (tx) => {
    await tx.unsafe(statement);
    throw new Error(`Permitted for rsl_app: ${statement}`);
  });
}

beforeAll(async () => {
  const { appUrl, migratorUrl } = getTestDbConfig();
  app = connectTestDb(appUrl);
  migrator = connectTestDb(migratorUrl);

  await migrator`drop table if exists rsl.rsl_isolation_probe`;
  await migrator`create table rsl.rsl_isolation_probe (id serial primary key, note text)`;
});

afterAll(async () => {
  await migrator`drop table if exists rsl.rsl_isolation_probe`;
  await Promise.all([app.end(), migrator.end()]);
});

describe("database isolation", () => {
  it("connects the tests with the two RSL roles", async () => {
    expect((await app`select current_user as name`)[0]?.name).toBe("rsl_app");
    expect((await migrator`select current_user as name`)[0]?.name).toBe("rsl_migrator");
  });

  it("keeps every rsl_* table, function and trigger inside schema rsl", async () => {
    const outside = await migrator`
      select 'relation' as kind, n.nspname as schema, c.relname as name
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where starts_with(c.relname, 'rsl_') and n.nspname <> 'rsl'
      union all
      select 'function', n.nspname, p.proname
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where starts_with(p.proname, 'rsl_') and n.nspname <> 'rsl'
      union all
      select 'trigger', n.nspname, t.tgname
        from pg_trigger t
        join pg_class c on c.oid = t.tgrelid
        join pg_namespace n on n.oid = c.relnamespace
       where not t.tgisinternal and starts_with(t.tgname, 'rsl_') and n.nspname <> 'rsl'`;
    expect([...outside]).toEqual([]);
  });

  it("prefixes every table in schema rsl with rsl_", async () => {
    const unprefixed = await migrator`
      select tablename from pg_tables where schemaname = 'rsl' and not starts_with(tablename, 'rsl_')`;
    expect([...unprefixed]).toEqual([]);
  });

  it("gives rsl_app no privileges on any table outside its schema", async () => {
    // The database is shared with another app, whose tables live in schema public.
    const exposed = await migrator`
      select c.relname as name
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f')
         and has_table_privilege('rsl_app', c.oid, 'select, insert, update, delete, truncate')`;
    expect([...exposed]).toEqual([]);
  });

  it.each(["rsl.rsl_isolation_denied", "public.isolation_denied"])("denies rsl_app CREATE TABLE %s", async (table) => {
    await expect(attemptAsApp(`create table ${table} (x int)`)).rejects.toMatchObject(PERMISSION_DENIED);
  });

  it("gives rsl_app DML on tables created by rsl_migrator", async () => {
    await app`insert into rsl.rsl_isolation_probe (note) values ('a')`;
    await app`update rsl.rsl_isolation_probe set note = 'b'`;
    expect([...(await app`select note from rsl.rsl_isolation_probe`)]).toEqual([{ note: "b" }]);
    await app`delete from rsl.rsl_isolation_probe`;
    expect([...(await app`select note from rsl.rsl_isolation_probe`)]).toEqual([]);
  });

  it.each([
    "truncate table rsl.rsl_isolation_probe",
    "alter table rsl.rsl_isolation_probe add column x int",
    "drop table rsl.rsl_isolation_probe",
  ])("denies rsl_app: %s", async (statement) => {
    await expect(attemptAsApp(statement)).rejects.toMatchObject(PERMISSION_DENIED);
  });

  it("does not let rsl_app change the migration journal", async () => {
    await expect(attemptAsApp("delete from rsl.rsl_drizzle_migrations")).rejects.toMatchObject(PERMISSION_DENIED);
  });

  it("has the two approved functions", async () => {
    const functions = await migrator`
      select p.proname as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'rsl' and p.proname in ('rsl_fn_set_updated_at', 'rsl_fn_forbid_update_delete')
       order by 1`;
    expect(functions.map((f) => f.name)).toEqual(["rsl_fn_forbid_update_delete", "rsl_fn_set_updated_at"]);
  });
});
