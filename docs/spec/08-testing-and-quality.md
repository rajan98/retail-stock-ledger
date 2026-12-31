# 08: Testing and quality

## 1. Test pyramid

| Level | Tool | Scope | Location | DB |
|---|---|---|---|---|
| Unit | Vitest (`unit`) | Pure functions: money, tax, WAC math, numbering format, alias normalization, permission maps, validators | `src/**/__tests__/*.test.ts` | none |
| Integration | Vitest (`integration`) | Services against a **real Postgres** (posting, cancel/reversal, settlements, concurrency, tenant isolation, migrations apply cleanly) | `src/**/__tests__/*.int.test.ts`, `tests/integration/` | Throwaway **embedded Postgres 17** ([ADR-0016](../adr/0016-embedded-test-database.md)); `DATABASE_URL_TEST` + `DIRECT_DATABASE_URL_TEST` override. CI: `postgres:17` service container |
| Component | Vitest (`component`, jsdom) + Testing Library | Client components (forms; later `DocumentLinesEditor`, `PaymentSplitInput`, `AllocationGrid`) | `src/**/__tests__/*.test.tsx` | none |
| E2E | Playwright (Chromium) | Critical user journeys in a browser | `tests/e2e/*.spec.ts` | Embedded Postgres with a seeded super admin |

**E2E setup:** `playwright.config.ts` runs `pnpm build`, then `tests/e2e/server.ts`, which starts an embedded database,
migrates it, creates the super admin of `tests/e2e/env.ts` and runs `next start` on port 3200. The developer database is
never used.

## 2. What must be tested (minimum)

- **Tax engine:** exclusive and inclusive pricing, intra vs inter, line and bill discounts, rounding edge cases (x.xx5),
  composition stores (no tax), zero-rated items, the example rates from the legacy analysis (6-decimal rates).
- **WAC:** sequences of in/out with a known expected avg. Negative stock then inward. Sale return at snapshot cost. Reversal.
- **Posting invariants** (from [02-domain-model.md](02-domain-model.md) §9) after every integration scenario, using the shared helper `assertLedgerInvariants(storeId)`.
- **Concurrency:** two parallel sales of the last unit with `block` policy → exactly one succeeds. Parallel numbering → no duplicates.
- **Tenant isolation:** for every module query and action, a user of org A gets `NOT_FOUND`/`FORBIDDEN` for org B IDs.
- **Permissions:** each role × each action matches the matrix in [05-auth-tenancy-rbac.md](05-auth-tenancy-rbac.md) §3 (table-driven test).
- **Entitlements:** limits (`stores.max`, `users.max`, storage) and feature toggles.
- **Period lock:** posting or cancelling on a closed day is rejected. It works after reopen.
- **Migrations:** a fresh DB with `pnpm db:migrate` → schema matches the Drizzle schema (`drizzle-kit check`), and no object outside `rsl` is created.
- **Database isolation:** `rsl_app` has no privileges on any table in `public`.

## 3. E2E journeys (Playwright)

Journeys 1 and 2 are implemented in `tests/e2e/onboarding.spec.ts`, plus switching between the stores of two
organizations; the others arrive with their phases.

1. Super admin creates an org with 2 stores allowed and its owner account → owner logs in.
2. Owner creates 2 stores and a cashier limited to store 1; the cashier cannot see store 2 or its stock.
3. Manager creates items → posts a purchase bill → stock and supplier balance update.
4. Cashier makes a walk-in sale (cash + UPI) → prints thermal → stock decreases.
5. Credit sale to a contractor → receipt later → customer balance is 0.
6. Supplier payment allocating to 2 bills + CD credit note → bills are marked paid.
7. Day closing with variance → next-day sale works → back-dated post to the closed day is blocked.
8. Daily summary entry for a past date.
9. Import items from the CSV template.

## 4. Quality gates (local before committing; CI manual)

`pnpm lint` → `pnpm typecheck` → `pnpm test` → `pnpm build` → `pnpm test:e2e` (when UI flows change). Run them locally
before committing. A failing gate blocks the commit and the merge.

GitHub Actions CI repeats lint, typecheck, migration check, tests (Postgres service container) and build. It runs only
when started manually (`workflow_dispatch`), is free for this public repo, and never deploys.

Lint rules (ESLint flat config) include:
- `no-restricted-imports`: block `@supabase/*` everywhere and `better-auth` outside `src/core/auth/better-auth`; block
  deep or relative imports into other modules (only `@/modules/<m>`, except `schema.ts` → `schema.ts`); `core` never
  imports modules (except the schema barrel); no `next/*` in `service*`/`queries*`.
- Ban `Number(` / `parseFloat(` on money fields via a custom rule or a code-review checklist item (review agent).
- `@typescript-eslint/no-explicit-any`: error.

## 5. Test data
- Tenancy tests build real orgs, stores and users through the services (`src/modules/tenancy/__tests__/fixtures.ts`).
  Later factories (one per entity, in `tests/factories/`) use services, not raw inserts, so invariants hold.
- Integration tests truncate `rsl` tables between files (`TRUNCATE … RESTART IDENTITY CASCADE` limited to schema `rsl`).
- By default each run starts its own embedded database (no setup; Windows needs no Docker) and removes it afterwards.
- With `DATABASE_URL_TEST`/`DIRECT_DATABASE_URL_TEST` set (both, also read from `.env.local`), tests use that database.
  It needs `APP_ENV=local` or CI, never staging or production, and they refuse a database that is the same as
  `DATABASE_URL`/`DIRECT_DATABASE_URL` (compared by project and database) unless `RSL_ALLOW_SHARED_TEST_DB=true`.
  **Do not set that flag once real RSL data exists.**
- Integration files run serially. Separate runs do not collide on the embedded database.
- Never use real client data in tests or seeds.

## 6. Performance checks (Phase 11)
- Seed a load dataset: 20k items, 2 stores, 1 year of daily sales (~150k sale lines). Measure the budgets in
  [00-product-overview.md](00-product-overview.md) §4 and record the results in a change record.
