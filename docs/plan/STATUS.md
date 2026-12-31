# STATUS: implementation tracker

> **Update this file at the end of every session** (see [AGENTS.md](../../AGENTS.md) §4).
> Status values: `not started` · `in progress` · `blocked` · `in review` · `done`.

## Phases

| Phase | Status | Branch / lane | Last updated | Notes |
|---|---|---|---|---|
| P00 Foundation | blocked | `phase/P00-foundation` | 2026-12-31 | Code done. Waiting on owner: test database, push for CI, Cloudflare |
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
**P00 Foundation**: code complete. Remaining checks, in order:
1. Database: run `pnpm db:migrate` and `pnpm test`, and check `/api/health` returns `ok: true`.
2. Push the branch and confirm CI is green (includes `cf:build`).
3. P00-T04 step 5: staging deploy (bootstrap, Hyperdrive, secrets, deploy, `/api/health`).

Then **P01-T02** (contract step for P01).

## Prerequisites (owner actions)
| Needed for | Action |
|---|---|
| P00-T03 (database tests) | Create a **separate Supabase project** for dev/test. In its SQL editor run [`00_rsl_bootstrap.sql`](../../db/bootstrap/00_rsl_bootstrap.sql) (replace the two passwords) and [`dev_isolation_fixture.sql`](../../db/bootstrap/dev_isolation_fixture.sql). Copy [`.env.example`](../../.env.example) to `.env.local` with `APP_ENV=local`, `DB_CONNECTION_MODE=direct`, session-pooler URLs (port 5432), `RSL_ALLOW_SHARED_TEST_DB=true`, `APP_URL=http://localhost:3000`, `STORAGE_PROVIDER=none`, and random `AUTH_SECRET` (32+ characters) and `CRON_SECRET` (16+). Never paste passwords in chat |
| Local `cf:build` / `cf:preview` | Node ≥ 22.19 (installed: 22.14); CI or WSL recommended on Windows |
| P00-T04 (deploy) | Cloudflare account on the Workers **Paid** plan and `wrangler login` |

## Open questions (ask the user; move to "Decisions" when answered)
1. Final production domain name. Does not block work: `APP_URL` is configuration.

## Decisions log (short; details in ADRs or change records)
| Date | Decision | Where |
|---|---|---|
| 2026-12-31 | No emails in v1 (Google is the likely provider later). Admins create accounts and set passwords. Platform admin and org owner/admin can add users | [ADR-0013](../adr/0013-admin-provisioned-accounts.md) |
| 2026-12-31 | GST is per store; small stores may be unregistered | [02-domain-model.md §6](../spec/02-domain-model.md#6-tax-gst-rules-implemented-once-in-srccoretax) |
| 2026-12-31 | Non-GST bills are titled "Bill of Supply" for now | [02-domain-model.md §6](../spec/02-domain-model.md#6-tax-gst-rules-implemented-once-in-srccoretax) |
| 2026-12-31 | Cashiers see stock only for their assigned stores | [Spec 05 §3](../spec/05-auth-tenancy-rbac.md#3-roles-and-permissions) |
| 2026-12-31 | English UI only. No Hindi/i18n | [06-ui-ux.md §7](../spec/06-ui-ux.md#7-formatting-and-locale) |
| 2026-12-31 | Dev/test database is a separate Supabase project (no local Docker) | [10-deployment §1](../spec/10-deployment-and-environments.md#1-environments) |
| 2026-12-31 | Use parallel subagents inside a phase, with serial contract and integration steps | [ADR-0014](../adr/0014-subagents-within-phases.md) |
| 2026-12-31 | One real ledger; optional owner PIN for Internal and Consolidated. Store-specific UI presets. Planned P01-T06 onward. | [Spec 11](../spec/11-restricted-access-and-store-profiles.md) |
| 2026-12-31 | Sales: both bill-wise invoices and daily summary | [modules/sales-and-invoicing.md](../spec/modules/sales-and-invoicing.md) |
| 2026-12-31 | Customer credit (khata) enabled. Walk-in ("flying") customer by default | [modules/parties-and-ledger.md](../spec/modules/parties-and-ledger.md) |
| 2026-12-31 | GST tax invoices (A4 + thermal) with WhatsApp share link | [modules/sales-and-invoicing.md](../spec/modules/sales-and-invoicing.md) |
| 2026-12-31 | Host on Cloudflare (Workers via OpenNext) first. Vercel-compatible. Docker/GCP skill ready but no Dockerfile yet | [ADR-0007](../adr/0007-hosting-cloudflare-opennext.md) |
| 2026-12-31 | DB schema `rsl` + `rsl_` underscore prefix | [ADR-0003](../adr/0003-schema-rsl-and-prefix.md) |
| 2026-12-31 | Barcode scanning out of scope for v1. Multiple users per store | [00-product-overview.md](../spec/00-product-overview.md) |

## Known gaps / tech debt
- Integration tests, CI and deploy are unverified (see Current task).
- CI has no E2E step yet (first journeys arrive in P01), and no deploy workflows or cron triggers.
- `/api/health` is public and does not use `defineRoute()`.
- `waitUntil()` does not extend serverless Node hosts (Vercel).
- TanStack Table is v9: check its API when building `DataTable` (P01).
- No self-service password reset or invitations until email is added (backlog).
- An admin who sets an owner's password knows it and could enrol that owner's first PIN. Owners should change their password, then set the PIN ([ADR-0013](../adr/0013-admin-provisioned-accounts.md)).
- OpenNext does not fully support Windows. If `pnpm cf:build` fails locally, run it in WSL or CI.
