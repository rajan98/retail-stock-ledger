---
name: rsl-db-migration
description: Rules and steps for any Retail Stock Ledger database change - new tables, columns, indexes, constraints, approved triggers/functions - using Drizzle (schema rsl, rsl_ prefix), including custom SQL migrations, destructive-change protocol, and re-generating migrations after parallel-lane rebases. Use whenever a schema.ts file or db/migrations changes.
---

# Database migrations (Drizzle, schema `rsl`)

Spec: [04-database.md](../../../docs/spec/04-database.md). ADRs 0002, 0003, 0004.

## Hard rules
1. Every table is declared with `rsl.table('rsl_<name>', …)` in the **owning module's** `schema.ts` and re-exported in `src/core/db/schema.ts`.
2. Names follow spec 04 §2 (`rsl_idx_…`, `rsl_uq_…`, `rsl_ck_…`, `rsl_trg_…`, `rsl_fn_…`). No hyphens. ≤ 63 chars.
3. Use the column helpers from `src/core/db/columns.ts` (`id()`, `money()`, `rate()`, `qty()`, `pct()`, `enumText()`, `enumCheck()`, `stdColumns()`, `docColumns()`, `versionColumn()`).
   Import `rsl` from `@/core/db/rsl-schema` and helpers from `@/core/db/columns`, never `@/core/db` (server-only).
4. Tenant tables have `org_id` (and `store_id` if store-owned) + indexes. Enumerations use `enumText` (text + CHECK) from `as const` arrays.
5. **Never** run `drizzle-kit push` on a shared or remote DB. Never edit an already-merged migration. Never touch objects outside schema `rsl`.
6. New DB functions or triggers beyond spec 04 §6 require an ADR. The only routine trigger work is attaching the two approved functions.

## Steps: table or column change
1. Edit `src/modules/<m>/schema.ts`.
2. `pnpm db:generate` → review the generated SQL in `db/migrations/` **line by line**:
   - only `rsl.` objects; correct types; defaults; `NOT NULL` with defaults or a backfill for existing rows.
3. If the new table has `updated_at`: `pnpm db:generate:custom --name=<table>_triggers` and add
   ```sql
   create trigger rsl_trg_<table_no_prefix>_set_updated_at before update on rsl.<table>
     for each row execute function rsl.rsl_fn_set_updated_at();
   ```
   If it is an append-only ledger (only with an ADR or spec approval):
   ```sql
   create trigger rsl_trg_<table_no_prefix>_append_only before update or delete on rsl.<table>
     for each row execute function rsl.rsl_fn_forbid_update_delete();
   ```
   (An integration test asserts that every `rsl` table with `updated_at` has the trigger.)
4. `pnpm db:migrate` (uses `DIRECT_DATABASE_URL`; this may be the shared Supabase database, so finish the review first)
   → `pnpm test`.
5. Update `docs/spec/04-database.md` (table catalog) + module spec "Tables".

## Destructive or risky changes (drop/rename column, type change, new NOT NULL)
Use **expand → migrate → contract** across two releases:
1. Release N: add the new column (nullable) + code writes both + backfill script/migration.
2. Release N+1: switch reads, add `NOT NULL`, drop the old column.
Write the plan in the change record. Back up schema `rsl` before deploying (spec 10 §7).

## Parallel lanes: regenerate before merging (critical)
If `main` received migrations after your branch was created:
1. `git rebase main`. On conflicts in `db/migrations/meta/*` or the journal, **take main's version**.
2. Delete **your** generated migration `.sql` files (and your entries from `meta/_journal.json` and your snapshot files).
3. `pnpm db:generate` → it creates one fresh migration after main's.
4. Recreate your custom SQL migrations (`pnpm db:generate:custom`) and paste their SQL back in.
5. Fresh test DB: with Docker, `docker compose down -v && docker compose up -d db`. On a Supabase database **that holds no
   real data only**, run `drop schema rsl cascade;` (never touch `public`) and then the bootstrap schema and grant
   statements. Then `pnpm db:migrate && pnpm test`.

## Review checklist
- [ ] Only schema `rsl`. Names follow the conventions.
- [ ] FKs indexed. Tenant columns present. CHECKs for enums and non-negative amounts.
- [ ] `updated_at` trigger attached where needed.
- [ ] Migration applies on an empty DB **and** on a DB with data (backfill considered).
- [ ] Spec 04 + module spec updated. Change record lists the migration file names.
