# P00: Foundation and tooling

- **Goal:** a running, deployable, tested skeleton with every cross-cutting core library, the DB bootstrap and the
  migration pipeline, so later phases only add business features.
- **Depends on:** nothing · **Parallel:** no
- **Read first:** [03-architecture.md](../../spec/03-architecture.md), [04-database.md](../../spec/04-database.md),
  [10-deployment-and-environments.md](../../spec/10-deployment-and-environments.md), [08-testing-and-quality.md](../../spec/08-testing-and-quality.md), ADRs 0001–0004, 0007, 0009
- **Owned paths:** everything (first phase)

## Tasks

### P00-T01 Scaffold the app
1. `pnpm create next-app` in the repo root: TypeScript, App Router, `src/` dir, Tailwind, ESLint, import alias `@/*`.
   Keep the existing docs and `.gitignore` (merge the Next.js ignores into it).
2. `tsconfig`: `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`. Add Prettier (+ `prettier-plugin-tailwindcss`).
3. `shadcn` init (neutral theme, CSS variables). Add base components: button, input, label, form, dialog, sheet, dropdown-menu,
   command, popover, select, table, tabs, badge, card, separator, skeleton, sonner, tooltip, alert, checkbox, textarea.
4. Install the runtime deps from [03-architecture.md §1](../../spec/03-architecture.md) (drizzle-orm, postgres, zod, decimal.js,
   date-fns, @date-fns/tz, uuidv7 (or equivalent), react-hook-form, @hookform/resolvers, @tanstack/react-table, nuqs, recharts,
   lucide-react, server-only) and dev deps (drizzle-kit, vitest, @testing-library/react, @playwright/test, tsx, dotenv).
5. Create the folder skeleton from [03-architecture.md §3](../../spec/03-architecture.md) (an `index.ts` in each core folder).
6. `package.json` scripts exactly as listed in [AGENTS.md §7](../../../AGENTS.md). Add `.nvmrc` (Node LTS), `.env.example` (all vars from spec 10 §3, no values).
7. Record the **pinned versions** in [03-architecture.md §1](../../spec/03-architecture.md) ("Pinned" column).

**Done when:** `pnpm dev` shows a placeholder home page. `pnpm lint`, `pnpm typecheck` and `pnpm build` pass.

### P00-T02 Core libraries (pure, unit-tested)
Implement per [07-shared-code-registry.md §1](../../spec/07-shared-code-registry.md): `core/env`, `core/ids`, `core/errors`,
`core/logger`, `core/money` (`D`, `sum`, `roundMoney`, `roundRate`, `formatMoney` en-IN, `formatQty`, `formatRate`,
`formatPct`, `amountInWords` Indian system), `core/dates` (`toBusinessDate`, `fiscalYearOf` → `2026-27`, formatters),
`core/runtime` (`getRuntime`, `getPlatformBindings` using OpenNext's `getCloudflareContext` when on Workers).
**Tests:** money rounding HALF_UP incl. `x.xx5`, en-IN grouping (`125998` → `₹1,25,998.00`), amount in words for 0, 1,
1,00,000, 1,25,998.50, FY boundaries (31 Mar / 1 Apr), timezone business date near midnight IST.

### P00-T03 Database plumbing
1. `db/bootstrap/00_rsl_bootstrap.sql` = [04-database.md §1.1](../../spec/04-database.md) (placeholders, not passwords).
2. Dev/test database = the owner's separate Supabase project ([STATUS prerequisites](../STATUS.md)); Docker is not installed.
   Create `db/bootstrap/dev_isolation_fixture.sql` (a dummy `public.ecommerce_dummy` table, dev/test only) and give the
   owner both scripts to run. Also add an optional `docker-compose.yml` (postgres:17) whose init script, like the CI
   service setup, creates schema `extensions`, grants usage on it, then runs both scripts with throwaway passwords.
3. `drizzle.config.ts` per [04-database.md §8](../../spec/04-database.md). `src/core/db/schema.ts` exports `rsl = pgSchema('rsl')`.
4. `src/core/db/columns.ts` (all helpers), `client.ts` (`getDb()` for `direct|pooled|hyperdrive`, per request, React `cache()`),
   `tx.ts` (`withTransaction`).
5. First custom migration `0000_rsl_core_functions.sql`: `rsl_fn_set_updated_at`, `rsl_fn_forbid_update_delete` ([04 §6](../../spec/04-database.md)).
6. Vitest config with two projects: `unit` (no DB) and `integration` (`*.int.test.ts`, files run serially, needs
   `DATABASE_URL_TEST` + `DATABASE_MIGRATOR_URL_TEST`). Global setup runs migrations on the test DB. Helper `truncateRsl()`
   with the guard in [08 §5](../../spec/08-testing-and-quality.md#5-test-data).
7. Integration test: after migrating, `select … from information_schema` shows **no RSL object outside schema `rsl`**, and `rsl_app` cannot read
   `public.ecommerce_dummy` and cannot create tables.

### P00-T04 CI, lint rules, Cloudflare deployment
1. ESLint: `no-restricted-imports` rules from [08-testing-and-quality.md §4](../../spec/08-testing-and-quality.md). `no-explicit-any` = error.
2. `.github/workflows/ci.yml`: install → lint → typecheck → test (Postgres service container + bootstrap) → build.
3. OpenNext Cloudflare: `@opennextjs/cloudflare` + `wrangler` dev deps, `open-next.config.ts`, `wrangler.jsonc`
   (`nodejs_compat`, 2026 compatibility date, assets, `HYPERDRIVE` binding, cron triggers placeholder), scripts `cf:build|cf:preview|cf:deploy`.
4. `src/app/api/health/route.ts` → `select 1` through `getDb()`.
5. Follow [rsl-fresh-deployment](../../../.github/skills/rsl-fresh-deployment/SKILL.md) steps 1–6 for **staging** (bootstrap on the
   Supabase project → Hyperdrive → secrets → migrate → deploy) and verify `/api/health` returns `ok` on Workers.
   (If no Cloudflare account access is available in the session, document the exact pending steps in STATUS.md.)

## Acceptance criteria
- [ ] Fresh clone + `.env.local` → `pnpm i` → `pnpm db:migrate` → `pnpm test` passes against the test database. _(needs database)_
- [ ] `pnpm build` and `pnpm cf:build` succeed. `pnpm cf:preview` serves `/api/health` with `ok: true` against the dev database. _(`build` passes; `cf:build` needs Node ≥ 22.19; health needs database)_
- [ ] CI is green on a PR. _(not pushed yet)_
- [ ] Isolation test proves `rsl_app` cannot touch non-`rsl` tables. _(written, not run)_
- [x] AGENTS.md §7 commands are accurate. Pinned versions are recorded.

## Docs to update
03-architecture (pinned versions, any deviation), 04-database (if bootstrap changed), 07-shared-code-registry (status → done),
10-deployment (any real-world deployment details), STATUS, change record(s), CHANGELOG.

## Handoff notes
**Built:** see the [change record](../../changes/2026-12-31-004-p00-foundation.md). Staging deploy (T04 step 5) is pending.

**P01 must know:**
- `getDb()` once per request; pass it as `ctx.db` (`defineAction`/`defineRoute` should create it).
- Schema files import `@/core/db/rsl-schema` and `@/core/db/columns`, not `@/core/db`. Re-export each in `src/core/db/schema.ts`.
- `created_by`/`updated_by` and document `*_by` columns are plain `uuid`; add the `rsl_users` foreign keys in a custom migration.
- Each new table with `updated_at` needs its trigger (custom migration). Add the integration test that asserts this.
- Rethrow Next `redirect()`/`notFound()` errors before `toActionResult`.
- `D()` rejects fractional JS numbers; forms and validators pass money and quantity as strings.
- Scripts that import `server-only` code run with `tsx --conditions=react-server`.
- shadcn uses `field` (no `form` component). Add `entry_visibility` column helper with the first table that needs it.
