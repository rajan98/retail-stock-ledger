# ADR-0016: Integration and E2E tests use a throwaway embedded Postgres

- **Status:** Accepted
- **Date:** 2026-12-31
- **Related:** amends [ADR-0015](0015-vercel-first-hosting.md) (database, test part); [spec 08](../spec/08-testing-and-quality.md);
  [spec 10](../spec/10-deployment-and-environments.md); [change record](../changes/2026-12-31-006-p01-auth-tenancy.md)

## Context
ADR-0015 let integration tests run against the shared Supabase database with `RSL_ALLOW_SHARED_TEST_DB=true`. The tests
`TRUNCATE` `rsl` tables, only one run at a time is safe, and each query crosses the internet. P01 adds the first
accounts and E2E journeys to that database. The development machine has no Docker.

## Decision
- `pnpm test` and `pnpm test:e2e` start their own **Postgres 17** from the `embedded-postgres` package in a temporary
  directory, run the real bootstrap SQL and the isolation fixture on it, apply the migrations and delete it afterwards
  (`tests/integration/embedded-db.ts`).
- Tests **never use the shared Supabase database by default**. `DATABASE_URL_TEST` + `DIRECT_DATABASE_URL_TEST` override
  the embedded database (CI uses its `postgres:17` service container). The safety guard of spec 08 §5 stays.
- There is no fallback from unset `*_TEST` variables to `DATABASE_URL`.

## Alternatives considered
| Option | Pros | Cons | Why not |
|---|---|---|---|
| Shared database with the flag (ADR-0015) | No new dependency | Truncates the app's tables, slow, one run at a time | Unsafe once accounts exist |
| Separate Supabase project | Same platform as production | Setup, cost, secrets, network | More than the tests need |
| Docker Postgres | Same as CI | Docker is not installed | Extra tooling for every contributor |

## Consequences
+ Tests need no configuration or network, cannot damage real data, and separate runs do not collide.
− A development dependency with platform binaries (`onlyBuiltDependencies` in `pnpm-workspace.yaml`); the version is
  pinned (`17.12.0-beta.19`).
− Supabase-specific behavior (pooler, extensions) is not covered by tests; smoke-test a real deployment.
