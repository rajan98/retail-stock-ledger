# STATUS: implementation tracker

> **Update this file at the end of every session** (see [AGENTS.md](../../AGENTS.md) §4).
> Status values: `not started` · `in progress` · `blocked` · `in review` · `done`.

## Phases

| Phase | Status | Branch / lane | Last updated | Notes |
|---|---|---|---|---|
| P00 Foundation | blocked | `phase/P00-foundation` | 2026-12-31 | Code done. Waiting on owner: run bootstrap SQL in the e-commerce Supabase project, create `.env.local` |
| P01 Auth, tenancy, shell | not started | | | |
| P02 Catalog | not started | | | |
| P03 Inventory core | not started | | | |
| P04 Parties and ledger | not started | | | |
| P05 Purchasing | not started | | | |
| P06 Sales and invoicing | not started | | | |
| P07 Cash and expenses | not started | | | |
| P08 Analytics and reports | not started | | | |
| P09 Media and storage | not started | | | |
| P10 Data import | not started | | | |
| P11 Hardening and go-live | not started | | | |

## Current task
**P00 Foundation**: code complete. After the owner actions below, in order:
1. Run `pnpm db:migrate`.
2. Run `pnpm test`.
3. Run `pnpm dev` and check `/api/health` returns `ok: true`.

Then **P01-T02** (contract step for P01). Deployment to Vercel comes later and is not a blocker.

## Prerequisites (owner actions)
| # | Action |
|---|---|
| a | In the **existing e-commerce Supabase project's** SQL editor, run [`00_rsl_bootstrap.sql`](../../db/bootstrap/00_rsl_bootstrap.sql) once, after replacing the two passwords (do not save the file with the passwords). Do **not** run `dev_isolation_fixture.sql` there |
| b | Create `.env.local` containing exactly the lines below. Never paste passwords in chat |

```dotenv
APP_ENV=local
NEXT_PUBLIC_SITE_URL=http://localhost:3000
# e-commerce transaction pooler URL (port 6543), but user rsl_app.<ref> and the app password
DATABASE_URL=
# session pooler URL (port 5432), user rsl_migrator.<ref> and the migrator password
DIRECT_DATABASE_URL=
# new random value, 32+ characters; not the e-commerce one
BETTER_AUTH_SECRET=
RSL_ALLOW_SHARED_TEST_DB=true
```

URL-encode special characters in passwords.

## Open questions (ask the user; move to "Decisions" when answered)
1. Final production domain name. Does not block work: `NEXT_PUBLIC_SITE_URL` is configuration.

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
| 2026-12-31 | One real ledger; optional owner PIN for Internal and Consolidated. Store-specific UI presets. Planned P01-T06 onward. | [Spec 11](../spec/11-restricted-access-and-store-profiles.md) |
| 2026-12-31 | Sales: both bill-wise invoices and daily summary | [modules/sales-and-invoicing.md](../spec/modules/sales-and-invoicing.md) |
| 2026-12-31 | Customer credit (khata) enabled. Walk-in ("flying") customer by default | [modules/parties-and-ledger.md](../spec/modules/parties-and-ledger.md) |
| 2026-12-31 | GST tax invoices (A4 + thermal) with WhatsApp share link | [modules/sales-and-invoicing.md](../spec/modules/sales-and-invoicing.md) |
| 2026-12-31 | ~~Host on Cloudflare first~~ (superseded). Docker/GCP skill ready but no Dockerfile yet | [ADR-0007](../adr/0007-hosting-cloudflare-opennext.md) |
| 2026-12-31 | DB schema `rsl` + `rsl_` underscore prefix | [ADR-0003](../adr/0003-schema-rsl-and-prefix.md) |
| 2026-12-31 | Barcode scanning out of scope for v1. Multiple users per store | [00-product-overview.md](../spec/00-product-overview.md) |

## Known gaps / tech debt
- Integration tests and CI are unverified (see Current task). Nothing is deployed.
- **Shared database:** integration tests `TRUNCATE` `rsl` tables in the shared project (`RSL_ALLOW_SHARED_TEST_DB=true`).
  Before real RSL data exists, remove the flag and use a separate test database ([ADR-0015](../adr/0015-vercel-first-hosting.md)).
- The isolation test covers table privileges in `public`, not functions. Checked 2026-12-31: the e-commerce app has no
  `SECURITY DEFINER` functions. Re-check if it adds any.
- CI runs only manually, has no E2E step yet (first journeys arrive in P01). There are no deploy workflows or cron jobs.
- `/api/health` is public and does not use `defineRoute()`.
- TanStack Table is v9: check its API when building `DataTable` (P01).
- No self-service password reset or invitations until email is added (backlog).
- An admin who sets an owner's password knows it and could enrol that owner's first PIN. Owners should change their password, then set the PIN ([ADR-0013](../adr/0013-admin-provisioned-accounts.md)).
