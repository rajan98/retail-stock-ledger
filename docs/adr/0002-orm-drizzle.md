# ADR-0002: Drizzle ORM + postgres.js

- **Status:** Accepted
- **Date:** 2026-12-31
- **Related:** [04-database.md](../spec/04-database.md)

## Context
We need a type-safe ORM that works on Cloudflare Workers and Node, supports a non-public Postgres schema, gives us SQL-level
control (row locks, `ON CONFLICT`, window functions for reports) and generates reviewable SQL migrations.

## Decision
Drizzle ORM with the `postgres` (postgres.js) driver. Tables are declared with `pgSchema('rsl').table('rsl_…')`.
Migrations use drizzle-kit `generate` (SQL files committed) with `schemaFilter: ['rsl']`, `tablesFilter: ['rsl_*']` and the journal table
`rsl.rsl_drizzle_migrations`. `drizzle-kit push` is allowed only on throwaway local DBs.

## Alternatives considered
| Option | Why not |
|---|---|
| Prisma | Heavier runtime/engine story on Workers, less SQL control for locking, multi-schema support is more awkward |
| Kysely | Excellent query builder but no schema-first migrations. More hand-written DDL |
| Raw SQL | No type safety, more boilerplate |

## Consequences
+ Type-safe, light, edge-compatible, SQL-like.
− `numeric` comes back as string, so decimals must go through `D()` (see ADR-0009).
