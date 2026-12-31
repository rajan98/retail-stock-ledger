# AGENTS.md: Retail Stock Ledger (RSL)

> **Every AI agent and human contributor must read this file first.**
> It defines the rules, the reading order, and the "Definition of Done" for every change.
> `CLAUDE.md` and `.github/copilot-instructions.md` only point here, so this file is the single source of agent rules.

## 1. What this project is

**Retail Stock Ledger (RSL)** is a multi-tenant SaaS web app that replaces the Excel ledgers small Indian retail stores
(paint, hardware, electrical, and similar) use today. It manages:

- the **item catalog** (brand, pack size, shade, GST, MRP, selling price)
- **stock inward** (purchase bills when a shipment arrives), returns, and supplier payments, credit notes and deposits
- **sales** (bill-wise GST invoices and a quick end-of-day summary), customer credit (khata) and receipts
- **stock** (an append-only stock ledger with weighted-average cost), adjustments and physical counts
- **cash** (expenses, day closing)
- **dashboards, reports and analytics**
- **multi-tenancy**: the platform super admin onboards organizations, an organization owns one or more stores, and users can access many stores. The store is switched from the top bar.

Stack: **Next.js (App Router) + TypeScript + Drizzle ORM + PostgreSQL (hosted on Supabase, accessed as plain Postgres)**.
The app is deployed to **Vercel** (Node serverless) and stays plain-Node and Docker-ready.

## 2. Mandatory reading order before any change

1. `AGENTS.md` (this file)
2. `docs/README.md`: the documentation map ("where is X?")
3. The spec file for the area you are touching, in `docs/spec/**` (module specs are in `docs/spec/modules/`)
4. `docs/spec/07-shared-code-registry.md`: **check this before writing any function or component**
5. When implementing a phase: `docs/plan/STATUS.md` and that phase's file in `docs/plan/phases/`
6. The latest 3–5 entries in `docs/changes/` to see recent history

Skills (step-by-step procedures) are in `.github/skills/<name>/SKILL.md`. Load the matching skill before you start:

| Situation | Skill |
|---|---|
| Implementing a phase or phase task from `docs/plan/phases/` | `rsl-implement-phase` |
| Any feature, bug fix or refactor outside a phase | `rsl-feature-change` |
| Adding or changing tables, columns, indexes, triggers or functions | `rsl-db-migration` |
| Writing change records, ADRs or spec updates | `rsl-documentation` |
| Fresh deployment to a new environment | `rsl-fresh-deployment` |
| Making the app Docker/GCP Cloud Run ready | `rsl-gcp-docker-deployment` |
| Moving the DB, storage, auth, email or hosting to another vendor | `rsl-vendor-switch` |
| Importing a client's existing Excel or CSV data | `rsl-client-data-import` |

Custom agents are in `.github/agents/`: `rsl-builder` (implements), `rsl-reviewer` (reviews against these rules), and
`rsl-planner` (turns new ideas into spec and plan updates).

## 3. Golden rules (non-negotiable)

1. **Vendor neutrality.** Never install or import `@supabase/*` or any other vendor SDK in app code. All vendor-specific
   access goes through an **adapter** in `src/core/<capability>/` (db, auth, storage, email). Switching vendors
   must only mean changing the adapter implementation and environment configuration.
2. **Database isolation.** All RSL database objects live in Postgres schema **`rsl`** and are prefixed **`rsl_`**
   (tables `rsl_items`, triggers `rsl_trg_*`, functions `rsl_fn_*`, indexes `rsl_idx_*`). Never read, alter or migrate any
   object outside schema `rsl`. The same database hosts other projects' tables. Do not use hyphens in identifiers.
3. **Business logic lives in TypeScript services.** The DB only enforces integrity (PK/FK/UNIQUE/CHECK, NOT NULL) and the
   short list of approved triggers in `docs/spec/04-database.md` §6. Adding any new trigger, function or procedure requires an ADR.
4. **No duplication.** If logic or UI already exists, reuse it. If you need the same thing in a second place, extract
   it into the shared location and register it in `docs/spec/07-shared-code-registry.md`. Never copy and paste business logic.
5. **Tenant isolation.** Every read and write of tenant data goes through the request context (`ctx.orgId`, `ctx.storeId`)
   and the scoping helpers in `src/core/db/scope.ts`. Never trust an `orgId`/`storeId` sent by the client.
6. **Money and quantity are decimals.** Never use JS `number` arithmetic for money, rates or quantities. Use the helpers in
   `src/core/money/`. The DB uses `numeric` types (see `docs/spec/04-database.md` §3).
7. **Ledgers are append-only.** `rsl_stock_movements`, `rsl_party_ledger_entries` and `rsl_audit_logs` are never updated or
   deleted. Fix mistakes with reversal entries.
8. **Posted documents are immutable.** A draft can be edited. A posted document can only be **cancelled**, which writes
   reversal entries. "Amend" means cancel plus clone to a new draft.
9. **Authorization on the server, every time.** Every server action or route handler goes through `defineAction()` /
   `defineRoute()`, which enforce authentication, membership, permissions (`requirePermission`) and entitlements
   (`requireEntitlement`). UI hiding alone is never authorization.
10. **Runtime portability.** Code runs on Vercel (Node serverless) and plain Node/Docker: no runtime filesystem writes,
    no in-process timers or background workers, no reliance on `middleware.ts`/`proxy.ts` for auth, and one lazily
    created DB client per instance (never connect at import time).
11. **Validate all input** with Zod schemas from the module's `validators.ts`. The client and server share the same schema.
12. **Documentation is part of the work.** A change is not done until the docs listed in §5 are updated.
13. **Never commit secrets or client data.** No `.env` files and no real client Excel files. Use `data/` (git-ignored) for local client files.
14. **When unsure, ask.** Ask the user rather than guess on business rules. Record unresolved questions in
    `docs/plan/STATUS.md` → "Open questions".

## 4. Definition of Done (every change, however small)

- [ ] Code follows the spec. If the spec was wrong or incomplete, the spec is updated **in the same change**.
- [ ] No duplicated logic. New shared functions or components are added to `docs/spec/07-shared-code-registry.md`.
- [ ] Types pass (`pnpm typecheck`), lint passes (`pnpm lint`), tests pass (`pnpm test`; plus `pnpm test:e2e` when UI flows change).
- [ ] New behavior has focused tests (see `docs/spec/08-testing-and-quality.md`).
- [ ] DB changes are made through Drizzle migrations only, following the `rsl-db-migration` skill.
- [ ] A change record is added in `docs/changes/` (template: `docs/changes/_template.md`).
- [ ] A one-line entry is added under `## [Unreleased]` in `CHANGELOG.md` that links to the change record.
- [ ] If a phase task was completed: `docs/plan/STATUS.md` is updated, plus the "Handoff notes" in the phase file.
- [ ] If an architectural decision was made or changed: an ADR is added or updated in `docs/adr/`.

## 5. What documentation to update for each kind of change

| You changed… | Update |
|---|---|
| A table, column, index, trigger or function | `docs/spec/04-database.md` + the module spec "Tables" section |
| A business rule or calculation | The module spec "Business rules" section |
| A route, page or screen | The module spec "Screens & routes" section + `docs/spec/06-ui-ux.md` if it is a layout or navigation change |
| A permission, role or entitlement | `docs/spec/05-auth-tenancy-rbac.md` |
| A shared function or component (new, renamed or moved) | `docs/spec/07-shared-code-registry.md` |
| An env var, deployment step or vendor adapter | `docs/spec/10-deployment-and-environments.md` + the related skill |
| An architecture decision | A new ADR in `docs/adr/` + link it from `docs/spec/03-architecture.md` |
| Anything | A change record in `docs/changes/` + a `CHANGELOG.md` line |

## 6. Repository map (target structure, created in Phase 00)

```
AGENTS.md / CLAUDE.md / CHANGELOG.md / README.md
.github/
  copilot-instructions.md      → points to AGENTS.md
  skills/<skill>/SKILL.md      → procedures (deployment, migrations, phases…)
  agents/*.agent.md            → custom agents (builder, reviewer, planner)
  workflows/ci.yml             → lint + typecheck + tests (manual run only)
docs/
  README.md                    → documentation map
  spec/                        → THE specification (source of truth)
  spec/modules/                → one spec per business module
  adr/                         → architecture decision records
  plan/                        → development plan, STATUS tracker, phase briefs
  changes/                     → one change record per change (history)
db/
  bootstrap/                   → one-time SQL run by the DB owner (schema + roles)
  migrations/                  → drizzle-kit generated + custom SQL migrations
  seeds/                       → system seed (units, expense categories) + demo seed
scripts/                       → CLI scripts (create super admin, reconcile stock…)
src/
  app/                         → Next.js routes ONLY (thin: parse params → call module)
  core/                        → shared kernel + vendor adapters (db, auth, storage, email, money, tax…)
  modules/<module>/            → business modules (catalog, inventory, parties, purchasing, sales…)
  components/ui/               → shadcn/ui generated primitives (do not edit by hand except theming)
  components/shared/           → app-wide reusable components (DataTable, MoneyInput, ItemCombobox…)
tests/                         → e2e (Playwright) + integration helpers
```

Module internal layout (same for every module, see `docs/spec/03-architecture.md` §5):
`index.ts` (public API) · `schema.ts` · `types.ts` · `validators.ts` · `service.ts` · `queries.ts` · `actions.ts` · `components/` · `__tests__/`.
**Other modules may import only from a module's `index.ts`** and its client-safe `actions`, `validators` and `types`
files (exception: `schema.ts` files import other modules' `schema.ts` directly, because drizzle-kit cannot load
`server-only` code). Tenancy table definitions live in `src/core/` (`docs/spec/03-architecture.md` §2).

## 7. Commands (finalized in Phase 00. Keep this list in sync with `package.json`.)

| Command | Purpose |
|---|---|
| `pnpm dev` | Local dev server (Node) |
| `pnpm build` | Next.js production build |
| `pnpm lint` / `pnpm typecheck` / `pnpm format` | Quality gates |
| `pnpm test` | Unit, component and integration tests (Vitest). Integration runs on a throwaway embedded Postgres; `DATABASE_URL_TEST` + `DIRECT_DATABASE_URL_TEST` override it (**truncates `rsl` tables** there). Unit only: `pnpm test --project unit` |
| `pnpm test:e2e` | Playwright end-to-end tests (builds the app, embedded database) |
| `pnpm db:generate` | Generate a migration from schema changes (drizzle-kit) |
| `pnpm db:generate:custom --name=<name>` | Create an empty custom SQL migration (for approved triggers/functions) |
| `pnpm db:migrate` | Apply migrations (uses `DIRECT_DATABASE_URL`) |
| `pnpm db:seed` | Seed system data (idempotent) |
| `pnpm rsl:create-super-admin` | Create or promote the platform super admin |

Run the quality gates locally before committing. GitHub Actions CI runs only when started manually.

## 8. Code conventions (summary; details in `docs/spec/03-architecture.md`)

- TypeScript `strict`. No `any` (use `unknown` + narrowing). No default exports except where Next.js requires them.
- File names `kebab-case.ts`; React components `PascalCase`; functions and variables `camelCase`; DB columns `snake_case`.
- Server-only files start with `import 'server-only'`. Client components start with `'use client'` and are kept small.
- Errors: throw `AppError` (from `src/core/errors`) with a stable `code`. Actions return `ActionResult<T>`.
- Comments only where intent is not obvious. Prefer clear names. Every exported service function has a one-line JSDoc.
- Enumerations: TypeScript `as const` arrays in the module's `types.ts` are the source of truth. The DB uses `text` + `CHECK`.

## 9. Working in phases

- Development follows `docs/plan/development-plan.md`. **Sequential is the default.**
- Parallel work is allowed only in the windows listed in the plan, using git worktrees and the rules in
  `docs/plan/development-plan.md` §5 (migration regeneration, folder ownership).
- Subagents inside one phase follow `docs/plan/development-plan.md` §8 (serial contract → parallel units → serial integration).
- At the end of every session, update `docs/plan/STATUS.md` and the phase "Handoff notes" so the next session (or a
  different model) can continue without context.
