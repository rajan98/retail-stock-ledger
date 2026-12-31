# ADR-0003: Dedicated `rsl` schema + `rsl_` prefix in the shared database

- **Status:** Accepted
- **Date:** 2026-12-31
- **Related:** [04-database.md §1–2](../spec/04-database.md)

## Context
RSL shares the Supabase Postgres database with an existing e-commerce project (tables in `public`). The owner asked for an
`rsl-` prefix and asked whether a separate database or schema is possible.

## Decision
- All RSL objects live in Postgres schema **`rsl`** (a schema is the namespace that separates tables inside one database).
- All object names **also** start with `rsl_` (underscore, not hyphen, because hyphens require quoting everywhere).
- Two dedicated roles: `rsl_migrator` (owner, DDL) and `rsl_app` (runtime DML only, no access to `public`).
- The `rsl` schema is not exposed through Supabase's Data API.

## Alternatives considered
| Option | Why not |
|---|---|
| Separate database in the same Supabase project | Supabase tooling, pooler and backups target `postgres`. More operational friction |
| Prefix only, in `public` | Weaker isolation. The app role could see or alter e-commerce tables. Data API exposure risk |
| Literal `rsl-` hyphen prefix | Every identifier would need double quotes, which is error-prone |

## Consequences
+ Clean isolation and easy export (`pg_dump --schema=rsl`) for a future vendor move.
− Slight redundancy (`rsl.rsl_items`). Accepted for clarity in shared tooling (SQL editor table lists).
