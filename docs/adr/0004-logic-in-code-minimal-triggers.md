# ADR-0004: Business logic in TypeScript; minimal approved triggers; no PG enums

- **Status:** Accepted
- **Date:** 2026-12-31
- **Related:** [04-database.md §6](../spec/04-database.md)

## Context
The owner wants the application to not be "database driven": logic should be readable and testable in code, and
portable. Some DB-level guarantees are still valuable.

## Decision
- All business rules (posting, costing, tax, settlements, numbering, permissions) are implemented in TypeScript services.
- The DB enforces integrity: PK/FK/UNIQUE/CHECK/NOT NULL, plus exactly two approved trigger functions:
  `rsl_fn_set_updated_at` and `rsl_fn_forbid_update_delete` (append-only ledgers).
- Enumerations are `text` + `CHECK` constraints generated from TS `as const` arrays (no Postgres enum types, which are
  painful to alter).
- No stored procedures, RLS policies or materialized views without a new ADR.

## Consequences
+ Logic is visible to any developer or model reading `src/`. Unit-testable. Vendor-portable.
− Integrity relies on all writes going through services. Mitigated by the append-only triggers, constraints,
  reconciliation jobs and integration tests.
