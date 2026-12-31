# 03: Architecture

## 1. Tech stack

Exact versions are pinned in `package.json` during Phase 00 and recorded in the table below (the "Pinned" column).

| Concern | Choice | Pinned | Why / ADR |
|---|---|---|---|
| Framework | **Next.js (App Router)**, React Server Components + Server Actions | next 16.5.3, react 19.3.1 | Full-stack TS, one codebase. `cacheComponents` stays off (§7) |
| Language | **TypeScript** (`strict`, `noUncheckedIndexedAccess`) | 5.9.3 | 7.x not yet used |
| Package manager | **pnpm** | 10.28.2 (Node 22) | |
| DB | **PostgreSQL** (Supabase-hosted, used as plain Postgres) | 17 | [ADR-0003](../adr/0003-schema-rsl-and-prefix.md) |
| ORM / migrations | **Drizzle ORM + drizzle-kit**, driver **postgres.js** | orm 0.45.4, kit 0.31.11, postgres 4.4.0 | [ADR-0002](../adr/0002-orm-drizzle.md) |
| Auth | **Better Auth** (self-hosted, tables in our schema) behind `AuthProvider` | _Phase 01_ | [ADR-0005](../adr/0005-auth-better-auth-behind-adapter.md) |
| Validation | **Zod** | 4.6.7 | Shared client/server schemas |
| UI | **Tailwind CSS** + **shadcn/ui** (Radix) + **lucide-react** icons | tailwind 4.3, shadcn 4.24.1 (`radix-nova`, `field` instead of `form`), lucide 1.98.0 | |
| Tables | **TanStack Table** | 9.3.8 | One shared `DataTable` |
| Forms | **React Hook Form** + `@hookform/resolvers/zod` | 7.94.0, resolvers 7.1.2 | |
| Charts | **Recharts** via shadcn chart components | 3.11.3 | |
| URL state | **nuqs** (filters, pagination, tabs in the URL) | 2.10.3 | Shareable report links |
| Command palette / combobox | **cmdk** (via shadcn `Command`) | 1.1.1 | Item search in POS |
| Toasts | **sonner** | 2.0.8 | |
| Dates | **date-fns** + **@date-fns/tz** | 4.4.0, 1.5.0 | Store timezone logic |
| Decimal math | **decimal.js** wrapped in `src/core/money` | 10.6.0 | [ADR-0009](../adr/0009-money-as-decimal.md) |
| Object storage | Supabase Storage REST API over `fetch` (no SDK), or any S3-compatible API via **aws4fetch** | _Phase 09_ | [ADR-0006](../adr/0006-storage-s3-compatible-adapter.md), [ADR-0015](../adr/0015-vercel-first-hosting.md) |
| Email | **Not in v1.** Later an HTTP email API adapter (Google likely) | | [ADR-0013](../adr/0013-admin-provisioned-accounts.md) |
| Spreadsheet import/export | **SheetJS CE** (from cdn.sheetjs.com), **client-side only** | _Phase 08/10_ | No heavy server work in serverless functions |
| Printing / PDF | Print-optimized HTML routes (A4 and 80 mm thermal CSS) → browser print / "Save as PDF" | | Works on every host |
| IDs | **UUID v7** generated in app (`uuidv7` package) | 1.2.1 | Time-sortable, portable |
| Logging | Small structured JSON logger over `console` (`src/core/logger`) | | Works on Vercel + Node |
| Unit/integration tests | **Vitest** (+ real Postgres for integration: test project, CI container) | 5.1.2 | |
| E2E tests | **Playwright** | 1.66.1 | |
| Hosting | **Vercel** (Node runtime, serverless). Plain Node / Docker compatible | Node ≥ 22.12 | [ADR-0015](../adr/0015-vercel-first-hosting.md) |
| CI | GitHub Actions, manual runs only (`workflow_dispatch`); never deploys | | [ADR-0015](../adr/0015-vercel-first-hosting.md) |

**Forbidden dependencies:** `@supabase/*`, `next-on-pages`, native addons (`bcrypt`, `argon2` native, `sharp` at runtime),
`pg-native`, any ORM other than Drizzle, any UI kit other than shadcn/Radix (to keep the UI consistent).

## 2. Layering

```
 Browser (React client components)
        │  form submit / server action call / fetch
        ▼
 src/app/**            Routes: page.tsx, layout.tsx, route.ts. THIN: read params, call module queries/actions, render.
        │
        ▼
 modules/*/actions.ts  'use server' entry points built with defineAction(): authn → context → permission →
        │              entitlement → Zod validation → call service → map errors → revalidate paths
        ▼
 modules/*/service.ts  Business logic (mutations). Pure TS. Receives (ctx, input, tx?). Uses other modules ONLY via
        │              their index.ts. Writes audit logs. No HTTP/Next.js imports.
        ▼
 modules/*/queries.ts  Read models for pages and reports (tenant-scoped). No mutations.
        │
        ▼
 core/db (Drizzle)     Shared client per server instance, transactions, scope helpers, column helpers
        │
        ▼
 PostgreSQL schema rsl
```

Rules:
- `src/app` must not contain business logic or Drizzle queries. It calls `queries.ts` (reads) or `actions.ts` (writes).
- `service.ts` must not import from `next/*` (keeps it testable and portable). Cache revalidation happens in `actions.ts`.
- Cross-module calls go through the target module's `index.ts` exports only (enforced by ESLint `no-restricted-imports`).
- `core/*` never imports from `modules/*`.
- When an earlier module needs later data, the later module composes it (e.g. `inventory.searchItemsWithStock`).
- Allowed module dependency direction (no cycles):
  `tenancy → catalog → inventory → parties → purchasing / sales → cash → analytics`. `media` and `data-import` may use any.
  `platform-admin` uses `tenancy`.

## 3. Folder structure

```
src/
  app/
    (public)/login/
    (tenant)/account/password/                    # change own password
    (platform)/platform/...                       # super admin console
    (tenant)/app/[orgSlug]/settings/...           # org-level settings (stores, users, org, import)
    (tenant)/app/[orgSlug]/[storeCode]/...        # store workspace (dashboard, sales, purchases, stock…)
    i/[token]/                                    # public shared invoice view
    api/auth/[...all]/route.ts                    # Better Auth handler (via AuthProvider)
    api/cron/[job]/route.ts                       # scheduled jobs (secured with CRON_SECRET)
    api/health/route.ts
  core/
    actions/        defineAction(), defineRoute(), ActionResult
    audit/          recordAudit()
    auth/           AuthProvider interface, better-auth implementation, permissions.ts, session helpers
    context/        RequestContext type, getRequestContext(), resolveTenant()
    db/             client.ts (lazy, one per instance), tx.ts, scope.ts, columns.ts, schema.ts (pgSchema 'rsl' + barrel)
    dates/          business date, fiscal year, store timezone
    entitlements/   registry.ts (keys + defaults), service.ts (requireEntitlement, getLimits)
    env/            env.ts (Zod-validated env accessor)
    errors/         AppError, error codes, toActionResult()
    logger/         logger.ts
    money/          decimal helpers, rounding, formatting (en-IN), amount in words
    numbering/      nextDocumentNumber()
    period-lock/    assertDateOpen()
    settings/       registry.ts (keys, types, defaults, scope), service.ts
    storage/        StorageAdapter interface + supabase, s3-compatible and memory (tests) implementations
    tax/            gst.ts (line + document computation, tax mode)
    ids/            newId() (uuid v7)
  modules/
    tenancy/ platform-admin/ catalog/ inventory/ parties/ purchasing/ sales/ cash/ analytics/ media/ data-import/
  components/
    ui/             shadcn primitives (generated; import `cn` from the shadcn `cn` package)
    shared/         reusable app components (see 07-shared-code-registry.md)
    layout/         AppShell, TopBar, StoreSwitcher, SideNav, MobileNav
  lib/utils.ts      shadcn re-export of `cn` (generated)
  hooks/            shared client hooks
  styles/           globals.css (Tailwind + theme tokens)
db/ bootstrap/ migrations/ seeds/
scripts/            create-super-admin.ts, reconcile-stock.ts, seed.ts
tests/              e2e/ (Playwright), integration/setup.ts, fixtures/
```

## 4. Request lifecycle (mutation)

```
Client form ──(server action)──▶ defineAction({ input: zodSchema, permission: 'purchase.write', entitlement?, audit? })
  1. auth.getSession()                       → 401 if none
  2. resolveTenant(orgSlug, storeCode)       → membership + store access check → 403
  3. org status check (suspended → read-only) → 403 for writes
  4. requirePermission(ctx, permission)       → 403
  5. requireEntitlement(ctx, key)             → 403 FEATURE_DISABLED
  6. input = schema.parse(raw)               → 422 with field errors
  7. result = await service.fn(ctx, input)   (service opens withTransaction(ctx, tx => …) as needed)
  8. revalidatePath / revalidateTag
  9. return { ok: true, data } | { ok: false, error: { code, message, fieldErrors? } }
```

`RequestContext` (built once per request, cached with React `cache()`):
```ts
type RequestContext = {
  userId: string; userEmail: string; platformRole: 'super_admin' | null;
  orgId: string; orgSlug: string; orgStatus: 'trial' | 'active' | 'suspended';
  storeId: string | null; storeCode: string | null; storeTimezone: string;
  role: OrgRole; permissions: ReadonlySet<Permission>;
  db: Db;                      // shared Drizzle instance from getDb()
  requestId: string; ip?: string; userAgent?: string;
};
```

## 5. Module layout (identical in every module)

| File | Contains | May import |
|---|---|---|
| `index.ts` | Public API: re-exports the services, queries, types and components other modules may use | own files |
| `schema.ts` | Drizzle table definitions for this module (all `rsl.table('rsl_…')`) | `core/db/columns`, `core/db/rsl-schema` (not `core/db`), other modules' `schema.ts` directly for FKs |
| `types.ts` | `as const` enums, domain types | – |
| `validators.ts` | Zod schemas for inputs (shared client + server) | `types.ts`, `core/money` |
| `service.ts` | Mutations and business rules (server-only) | core, other modules' `index.ts` |
| `queries.ts` | Read models (server-only) | core |
| `actions.ts` | `'use server'` wrappers created with `defineAction` | service, validators |
| `components/` | UI for this module | `components/shared`, `components/ui` |
| `__tests__/` | Unit + integration tests | anything |

Big modules may split `service.ts` into `service/<feature>.ts`, re-exported from `service/index.ts`.

## 6. Adapters (vendor seams)

| Capability | Interface (in `src/core/…`) | Implementations | Selected by |
|---|---|---|---|
| Database | Drizzle `Db` from `core/db/client.ts#getDb()` | `postgres.js` over any Postgres URL, pooled or direct | `DATABASE_URL` |
| Auth | `AuthProvider` (`getSession`, `signInWithPassword`, `signOut`, `createUser`, `setPassword`, `changePassword`, `handler`) | `better-auth` | `AUTH_PROVIDER` (`better-auth`) |
| Object storage | `StorageAdapter` (`createUploadUrl`, `createDownloadUrl`, `head`, `delete`, `copy`) | `supabase` (Storage REST API), `s3` (any S3-compatible: GCS interop, R2, AWS S3, Supabase S3), `memory` (tests), `none` (default) | `STORAGE_PROVIDER` |
| Email (backlog) | `EmailAdapter` (`send({ to, subject, html, text })`) | none in v1 | `EMAIL_PROVIDER` |
| Scheduler | HTTP endpoint `/api/cron/[job]` + `CRON_SECRET` | Vercel Cron (`vercel.json`), Cloud Scheduler | platform config |

Adding a vendor = add a new implementation file + a value for the selector env var + docs ([rsl-vendor-switch](../../.github/skills/rsl-vendor-switch/SKILL.md)).

### 6.1 DB connection rules (Vercel serverless)
- **Never** connect at import time. `getDb()` creates **one client per server instance** on first use and reuses it.
  Request code still receives it as `ctx.db`.
- The client always uses `prepare: false` and `max_pipeline: 1`, as the Supabase transaction pooler (port 6543) requires.
- Migrations and scripts use `DIRECT_DATABASE_URL` (session pooler, port 5432).
- All Drizzle tables are schema-qualified (`rsl.table(...)`), so `search_path` does not matter.
- Long work (imports) is chunked: the client sends batches of ≤ 500 rows per action call.

### 6.2 Serverless rules
- No runtime filesystem writes, in-process timers or background workers. Use `after()` from `next/server` for work
  that runs after the response, and cron routes for scheduled work.
- Do not rely on `middleware.ts`/`proxy.ts` for auth.

## 7. Caching and rendering
- Tenant pages are **dynamic** (per-user data). No ISR. No `fetch` cache for tenant data.
- Revalidation after mutations: `revalidatePath` on the affected list and detail routes.
- Reference data (units, settings registry) may use `React.cache()` per request. There is no cross-request in-memory cache (server instances are stateless).

## 8. Errors and logging
- `AppError(code, message, { details, cause })`; the HTTP status follows from the code. Codes: `UNAUTHENTICATED`, `FORBIDDEN`, `ORG_SUSPENDED`, `FEATURE_DISABLED`,
  `LIMIT_REACHED`, `NOT_FOUND`, `VALIDATION`, `CONFLICT`, `INSUFFICIENT_STOCK`, `PERIOD_LOCKED`, `INVALID_STATE`, `INTERNAL`.
- Unknown errors are logged with `requestId` and returned as `INTERNAL` with no internals leaked.
- The logger emits JSON lines: `{ level, msg, requestId, orgId, storeId, userId, ...fields }`.

## 9. Decisions index
[ADR-0012](../adr/0012-restricted-entry-visibility.md): resolve entry visibility in server request context,
defaulting to authorized entries; scope every consumer, not just the dashboard.
[ADR-0015](../adr/0015-vercel-first-hosting.md): Vercel first, shared Supabase project.
See [docs/adr/README.md](../adr/README.md).
