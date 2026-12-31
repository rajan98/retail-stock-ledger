# Change records

Every change (feature, fix, refactor, docs, schema, config) gets **one change record** in this folder. It is the detailed
history behind each `CHANGELOG.md` line: what changed, why, how, and where. A later model can understand a past change
just by reading its record.

## Rules
- File name: `YYYY-MM-DD-NNN-short-slug.md`. `NNN` is a 3-digit counter for that day, e.g. `2027-01-05-002-purchase-bill-posting.md`.
- One record per session, PR or logical change. Large phases produce several records (usually one per task).
- Copy [_template.md](_template.md). Fill **every** section (write "None" if empty).
- List **exact paths** of the files touched and the spec sections updated. This is the index future models use.
- Add the matching one-liner under `## [Unreleased]` in [CHANGELOG.md](../../CHANGELOG.md), linking to the record.
- Never edit an old record to change history. If something was wrong, write a new record that references it.

## Index (newest first)
| Date | Record | Summary |
|---|---|---|
| 2027-01-01 | [001-p04-parties](2027-01-01-001-p04-parties.md) | P04 suppliers, customers, party ledger, settlements, opening balances, statements and aging |
| 2026-12-31 | [008-p03-inventory-core](2026-12-31-008-p03-inventory-core.md) | P03 stock ledger, adjustments, counts, stock views, tax engine and document infrastructure |
| 2026-12-31 | [007-p02-catalog](2026-12-31-007-p02-catalog.md) | P02 item master, pricing, price history, aliases and fuzzy search |
| 2026-12-31 | [006-p01-auth-tenancy](2026-12-31-006-p01-auth-tenancy.md) | P01 sign-in, tenancy, app shell, platform console, restricted views, embedded test database |
| 2026-12-31 | [005-vercel-first](2026-12-31-005-vercel-first.md) | Vercel-first hosting, env names, Cloudflare removal, shared database |
| 2026-12-31 | [004-p00-foundation](2026-12-31-004-p00-foundation.md) | P00 app skeleton, core libraries, database plumbing, CI, Cloudflare |
| 2026-12-31 | [003-pre-implementation-decisions](2026-12-31-003-pre-implementation-decisions.md) | Owner answers, plan fixes, subagent rules |
| 2026-12-31 | [002-restricted-views](2026-12-31-002-restricted-views.md) | Owner access and store profiles |
| 2026-12-31 | [001-initial-planning](2026-12-31-001-initial-planning.md) | Specification, architecture, DB design, phase plan, agent rules, skills and agents |
