# Changelog

All notable changes to this project are documented here. Each entry links to a detailed change record in
[`docs/changes/`](./docs/changes/README.md). The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

Rules:
- Add your line under `## [Unreleased]` in the right group (`Added`, `Changed`, `Fixed`, `Removed`, `Security`, `Docs`).
- Format: `- <short summary> ([change record](docs/changes/<file>.md))`.
- When a release or deployment is cut, rename `[Unreleased]` to `[x.y.z] - YYYY-MM-DD` and start a new `[Unreleased]`.

## [Unreleased]

### Changed
- Vercel-first hosting: aligned env names, one DB client per server instance, Cloudflare files and packages removed, manual CI, stricter isolation test ([change record](docs/changes/2026-12-31-005-vercel-first.md)).

### Added
- App foundation: Next.js skeleton, core libraries, database bootstrap and migrations, CI, Cloudflare setup, `/api/health` ([change record](docs/changes/2026-12-31-004-p00-foundation.md)).

### Docs
- Recorded owner decisions, fixed plan dependencies and added subagent rules ([change record](docs/changes/2026-12-31-003-pre-implementation-decisions.md)).
- Planned optional owner-only ledger views and per-store retail profiles ([change record](docs/changes/2026-12-31-002-restricted-views.md)).
- Initial product specification, architecture, database design, phase-wise development plan, AI agent rules, skills and
  custom agents ([change record](docs/changes/2026-12-31-001-initial-planning.md))
