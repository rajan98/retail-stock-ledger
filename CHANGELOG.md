# Changelog

All notable changes to this project are documented here. Each entry links to a detailed change record in
[`docs/changes/`](./docs/changes/README.md). The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

Rules:
- Add your line under `## [Unreleased]` in the right group (`Added`, `Changed`, `Fixed`, `Removed`, `Security`, `Docs`).
- Format: `- <short summary> ([change record](docs/changes/<file>.md))`.
- When a release or deployment is cut, rename `[Unreleased]` to `[x.y.z] - YYYY-MM-DD` and start a new `[Unreleased]`.

## [Unreleased]

### Security
- An existing account joins another organization only through the super admin with a new password, and promotion to super admin sets a new password; switching store revokes unlock grants; sign-out is audited ([change record](docs/changes/2026-12-31-006-p01-auth-tenancy.md#review-fixes)).
- Sign-in, password and PIN attempt limits, server-side authorization for every tenant action, append-only audit log ([change record](docs/changes/2026-12-31-006-p01-auth-tenancy.md)).

### Changed
- Tests run on a throwaway embedded Postgres instead of the shared database ([change record](docs/changes/2026-12-31-006-p01-auth-tenancy.md)).
- Vercel-first hosting: aligned env names, one DB client per server instance, Cloudflare files and packages removed, manual CI, stricter isolation test ([change record](docs/changes/2026-12-31-005-vercel-first.md)).

### Added
- Parties: suppliers, customers with credit and walk-in, party ledger, settlements, opening balances, statements and aging ([change record](docs/changes/2027-01-01-001-p04-parties.md)).
- Inventory: stock ledger with weighted-average cost, opening stock, adjustments, phone-friendly counts, stock list and cards; GST engine, numbering and day lock ([change record](docs/changes/2026-12-31-008-p03-inventory-core.md)).
- Catalog: brands, categories, groups, units, items with per-store pricing and price history, bulk pricing, aliases and fuzzy search ([change record](docs/changes/2026-12-31-007-p02-catalog.md)).
- Sign-in, organizations, stores and users, app shell with store switcher, platform console, owner-only restricted views and store profiles ([change record](docs/changes/2026-12-31-006-p01-auth-tenancy.md)).
- App foundation: Next.js skeleton, core libraries, database bootstrap and migrations, CI, Cloudflare setup, `/api/health` ([change record](docs/changes/2026-12-31-004-p00-foundation.md)).

### Docs
- Recorded owner decisions, fixed plan dependencies and added subagent rules ([change record](docs/changes/2026-12-31-003-pre-implementation-decisions.md)).
- Planned optional owner-only ledger views and per-store retail profiles ([change record](docs/changes/2026-12-31-002-restricted-views.md)).
- Initial product specification, architecture, database design, phase-wise development plan, AI agent rules, skills and
  custom agents ([change record](docs/changes/2026-12-31-001-initial-planning.md))
