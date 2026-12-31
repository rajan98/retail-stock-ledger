# STATUS: implementation tracker

> **Update this file at the end of every session** (see [AGENTS.md](../../AGENTS.md) §4).
> Status values: `not started` · `in progress` · `blocked` · `in review` · `done`.

## Phases

| Phase | Status | Branch / lane | Last updated | Notes |
|---|---|---|---|---|
| P00 Foundation | done | `phase/P00-foundation` | 2026-12-31 | Database verified. Owner ran `revoke create on schema public from public`. Merged to `main` |
| P01 Auth, tenancy, shell | done | `phase/P01-auth-tenancy` | 2026-12-31 | Merged to `main` with P02 |
| P02 Catalog | done | `phase/P02-catalog` | 2026-12-31 | Review findings fixed. 365 unit, component and integration tests and 11 E2E journeys pass. Merged to `main` |
| P03 Inventory core | done | `phase/P03-inventory-core` | 2027-01-01 | Review findings fixed. Merged to `main` with P04 |
| P04 Parties and ledger | done | `phase/P04-parties` | 2027-01-01 | Review findings fixed. 572 unit, component and integration tests and 28 E2E journeys pass. Merged to `main` |
| P05 Purchasing | not started | | | |
| P06 Sales and invoicing | not started | | | |
| P07 Cash and expenses | not started | | | |
| P08 Analytics and reports | not started | | | |
| P09 Media and storage | not started | | | |
| P10 Data import | not started | | | |
| P11 Hardening and go-live | not started | | | |

## Current task
**Nothing is in progress.** P00–P04 are merged to `main`. Next: **P05 Purchasing**
([brief](phases/phase-05-purchasing.md)); **P06 Sales** may run in a second lane ([plan §3](development-plan.md)).

## Start here (new session, model or IDE)
1. Read [AGENTS.md](../../AGENTS.md), this file, then the phase brief and its "Read first" list.
2. Read the handoff notes of [P02](phases/phase-02-catalog.md#handoff-notes),
   [P03](phases/phase-03-inventory-core.md#handoff-notes) and [P04](phases/phase-04-parties-ledger.md#handoff-notes), and
   [07-shared-code-registry.md](../spec/07-shared-code-registry.md) before writing any function or component.
3. Skills in `.github/skills/*/SKILL.md` are plain procedures: if your tool does not load them, open them yourself
   (`rsl-implement-phase`, `rsl-db-migration`, `rsl-documentation`).
4. Branch from `main`: `git checkout -b phase/P05-purchasing`.

### How each phase has been built
Serial contract first (schema, `types.ts`, `validators.ts`, migrations, commit), then parallel agents with separate
folders if your tool supports them (otherwise do the units in order), then integrate (`index.ts`, nav), E2E journeys,
code and security review, docs.

### Commands and gotchas
- Gates: `pnpm typecheck`, `pnpm lint`, `pnpm test` (about 2 min), `pnpm test:e2e` (builds first, about 4 min). Tests use
  an embedded Postgres; Docker is not needed. The owner develops on Windows PowerShell.
- Migrations: `pnpm db:generate --name=x`, then `pnpm db:generate:custom --name=x` for triggers and user foreign keys,
  then `pnpm db:migrate` (the shared Supabase database, schema `rsl` only). Never edit an applied migration and never run
  `drizzle-kit migrate` or `push`. Name any constraint that would exceed 63 characters.
- Module imports: only another module's `index`, `types`, `validators` or `*actions` (lint enforces it). To read a table
  the lint rule hides, import it from `@/core/db/schema`.
- Tests that fake `entryView: "internal"` must mock `requireLedgerAccess` (see the inventory and parties tests).
- `@testing-library/user-event` is not installed; component tests use `fireEvent`.
- `.env.local` holds real secrets: never print or commit it. The GitHub repository is public.

## Prerequisites (owner actions)
Done: bootstrap SQL, `.env.local`, `revoke create on schema public from public`, migrations `0000`–`0013` and the
system seed. To try the app locally:
1. Set `ADMIN_EMAIL` / `ADMIN_PASSWORD` in `.env.local`, or type them when asked.
2. `pnpm rsl:create-super-admin`, then `pnpm dev`, and sign in at `/login`.
3. Create an organization and store in the platform console, then add items, **Stock → Opening stock**, and suppliers
   and customers with **Money → Opening balances**.

## Open questions (ask the user; move to "Decisions" when answered)
1. Final production domain name. Does not block work: `NEXT_PUBLIC_SITE_URL` is configuration.
2. Credit note numbers such as `PH/CN/26-27/00001` are 17 characters; GST allows 16. Shorten the format before P06?
   (Suggested: the compact invoice style, e.g. `PHC2627-00001`.)
3. Cashiers have `customer.write`, so they can turn on customer credit with no limit. Should only owners, admins and
   managers be able to grant credit? (Suggested: yes. Ask before P06.)
4. An open amount with no due date counts as overdue from the day after its date. Is that right? (Matters for P06 sales.)

## Decisions log (short; details in ADRs or change records)
| Date | Decision | Where |
|---|---|---|
| 2026-12-31 | No emails in v1 (Google is the likely provider later). Admins create accounts and set passwords. Platform admin and org owner/admin can add users | [ADR-0013](../adr/0013-admin-provisioned-accounts.md) |
| 2026-12-31 | GST is per store; small stores may be unregistered | [02-domain-model.md §6](../spec/02-domain-model.md#6-tax-gst-rules-implemented-once-in-srccoretax) |
| 2026-12-31 | Non-GST bills are titled "Bill of Supply" for now | [02-domain-model.md §6](../spec/02-domain-model.md#6-tax-gst-rules-implemented-once-in-srccoretax) |
| 2026-12-31 | Cashiers see stock only for their assigned stores | [Spec 05 §3](../spec/05-auth-tenancy-rbac.md#3-roles-and-permissions) |
| 2026-12-31 | English UI only. No Hindi/i18n | [06-ui-ux.md §7](../spec/06-ui-ux.md#7-formatting-and-locale) |
| 2026-12-31 | Vercel first; Cloudflare removed. RSL shares the e-commerce Supabase database, with no separate test database for now. CI runs only manually | [ADR-0015](../adr/0015-vercel-first-hosting.md) |
| 2026-12-31 | ~~Dev/test database is a separate Supabase project~~ (replaced by ADR-0015) | [10-deployment §1](../spec/10-deployment-and-environments.md#1-environments) |
| 2026-12-31 | Use parallel subagents inside a phase, with serial contract and integration steps | [ADR-0014](../adr/0014-subagents-within-phases.md) |
| 2026-12-31 | One real ledger; optional owner PIN for Internal and Consolidated. Store-specific UI presets. Built in P01-T06. | [Spec 11](../spec/11-restricted-access-and-store-profiles.md) |
| 2026-12-31 | Tests run on a throwaway embedded Postgres, not the shared database | [ADR-0016](../adr/0016-embedded-test-database.md) |
| 2026-12-31 | An existing account is added to another organization only by the super admin, with a new password. Promotion to super admin sets a new password. Nobody sets their own password on admin screens | [ADR-0013](../adr/0013-admin-provisioned-accounts.md) |
| 2026-12-31 | Document prefix unique per organization (distinct GST invoice numbers). Unregistered stores keep no GSTIN but may set a state. Org slug cannot change. Reserved store codes `settings`, `overview`, `new`; reserved slugs `no-access`, `new` | [Spec 05 §2.3](../spec/05-auth-tenancy-rbac.md#23-identifiers-and-store-rules) |
| 2026-12-31 | A member without "all stores" needs at least one store. Org admins cannot set the platform admin's password. The "only membership" password rule counts disabled memberships | [Spec 05 §1.1](../spec/05-auth-tenancy-rbac.md#11-account-management) |
| 2026-12-31 | PIN: 6 digits, no repeated or straight runs. One unlock grant per browser session, 10 minutes; switching store locks | [Spec 11 §2](../spec/11-restricted-access-and-store-profiles.md#2-enforcement-and-lifecycle) |
| 2026-12-31 | Store profile overrides are `{ columns, fieldLabels, dashboardCards }` | [Spec 11 §4](../spec/11-restricted-access-and-store-profiles.md#4-store-profiles) |
| 2026-12-31 | Sales: both bill-wise invoices and daily summary | [modules/sales-and-invoicing.md](../spec/modules/sales-and-invoicing.md) |
| 2026-12-31 | Customer credit (khata) enabled. Walk-in ("flying") customer by default | [modules/parties-and-ledger.md](../spec/modules/parties-and-ledger.md) |
| 2026-12-31 | GST tax invoices (A4 + thermal) with WhatsApp share link | [modules/sales-and-invoicing.md](../spec/modules/sales-and-invoicing.md) |
| 2026-12-31 | ~~Host on Cloudflare first~~ (superseded). Docker/GCP skill ready but no Dockerfile yet | [ADR-0007](../adr/0007-hosting-cloudflare-opennext.md) |
| 2026-12-31 | DB schema `rsl` + `rsl_` underscore prefix | [ADR-0003](../adr/0003-schema-rsl-and-prefix.md) |
| 2026-12-31 | Barcode scanning out of scope for v1. Multiple users per store | [00-product-overview.md](../spec/00-product-overview.md) |

## Known gaps / tech debt
- CI has not run yet (manual, available once the workflow is on `main`). Nothing is deployed.
- The isolation test covers table privileges in `public`, not functions. Checked 2026-12-31: the e-commerce app has no
  `SECURITY DEFINER` functions. Re-check if it adds any.
- CI runs only manually and has no E2E step. There are no deploy workflows or cron jobs.
- `/api/health` is public and does not use `defineRoute()`.
- No nav entries for later modules yet.
- TopBar quick actions (New Sale, Purchase) are deferred until their pages exist.
- `jsdom` is held at 27 (Node 22.14). `DataTable` uses TanStack Table v9.
- E2E covers onboarding, catalog, inventory and parties (`tests/e2e/*.spec.ts`). `DataTable` sorting and paging are not
  tested in the UI.
- The 30-day session cookie is only extended by server actions, not by page views: someone who only browses must sign in
  again 30 days after the cookie was last set.
- An admin who set a member's password still knows it if an owner later promotes that member to owner. The member should
  change their password first ([ADR-0013](../adr/0013-admin-provisioned-accounts.md)).
- Opening the overview or settings by a full page load does not revoke a store's unlock grant (it never applies there;
  [Spec 11 §6](../spec/11-restricted-access-and-store-profiles.md#6-p01-status-and-deviations)).
- Implicit unlock revocations (password, membership, entitlement changes) are not audited separately.
- Before a non-Vercel deployment, fix `x-forwarded-for` trust ([09-security.md](../spec/09-security.md)).
- No self-service password reset or invitations until email is added (backlog).
- Whoever sets an owner's password (the super admin) knows it and could enrol that owner's first PIN. Owners should change
  their password, then set the PIN ([ADR-0013](../adr/0013-admin-provisioned-accounts.md)).
- Catalog: `ItemCombobox` is not on a sales or purchase page until P05/P06; clearing a price adds no history row (audit
  only); aliases carry no `entry_visibility`, so internal bills must not create them (P05).
- Inventory: no dead-stock status until P08; `useAutosaveDraft` is not used yet (purchase bills, P05); posted documents
  keep no `confirmNegative` flag beyond the audit log.
- Parties: balances and aging are per current store only; aging for a past date uses today's amounts still due; overdue
  without a due date counts from the document date; the walk-in customer row is first created by sales (P06).
