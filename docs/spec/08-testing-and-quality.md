# 08: Testing and quality

## 1. Test pyramid

| Level | Tool | Scope | Location | DB |
|---|---|---|---|---|
| Unit | Vitest | Pure functions: money, tax, WAC math, numbering format, alias normalization, permission maps, validators | `src/**/__tests__/*.test.ts` | none |
| Integration | Vitest | Services against a **real Postgres** (posting, cancel/reversal, settlements, concurrency, tenant isolation, migrations apply cleanly) | `src/modules/*/__tests__/*.int.test.ts`, `tests/integration/` | Dev: the shared database with `RSL_ALLOW_SHARED_TEST_DB=true` until real data exists, then a separate one (`DATABASE_URL_TEST`). CI: `postgres:17` service container |
| Component | Vitest + Testing Library | Complex client components (`DocumentLinesEditor`, `PaymentSplitInput`, `AllocationGrid`) | `src/components/**/__tests__` | none |
| E2E | Playwright | Critical user journeys in a browser | `tests/e2e/*.spec.ts` | Seeded local DB |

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
- Factories in `tests/factories/` (one per entity) built on the services, not on raw inserts, so invariants hold.
- Integration tests truncate `rsl` tables between files (`TRUNCATE … RESTART IDENTITY CASCADE` limited to schema `rsl`).
- `truncateRsl()` and the integration setup run only with `APP_ENV=local` (set explicitly) or in CI, never for staging
  or production. They refuse a test database that is the same database as `DATABASE_URL`/`DIRECT_DATABASE_URL`
  (compared by project and database, not URL text) unless `RSL_ALLOW_SHARED_TEST_DB=true`.
- With that flag set and `DATABASE_URL_TEST`/`DIRECT_DATABASE_URL_TEST` unset, tests use `DATABASE_URL`/`DIRECT_DATABASE_URL`.
  **Once real RSL data exists, remove the flag and use a separate test database.**
- One test run at a time per database: integration files run serially, and parallel subagents do not run them.
- Never use real client data in tests or seeds.

## 6. Performance checks (Phase 11)
- Seed a load dataset: 20k items, 2 stores, 1 year of daily sales (~150k sale lines). Measure the budgets in
  [00-product-overview.md](00-product-overview.md) §4 and record the results in a change record.
