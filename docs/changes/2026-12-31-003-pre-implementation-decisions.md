# 2026-12-31-003: Pre-implementation decisions and plan verification

- **Type:** docs
- **Phase / task:** n/a
- **Author:** AI assistant (Copilot SDK in VS Code)
- **Status:** done

## Summary
Records the owner's answers (no email, admin-set passwords, optional GST per store, cashier store limits, English only,
undecided domain) and fixes plan problems found before implementation. Adds rules for parallel subagents.

## Approach
Reviewed all phase briefs and specs. Fixed:
- catalog needing inventory data (dependency cycle) → `lockBaseUnits` and `searchItemsWithStock`;
- columns referencing tables created later, or `core` referencing modules → deferred foreign keys;
- unregistered stores with tax-inclusive prices → no back-calculation;
- daily-summary and invoice numbers could collide → compact format only for `sale`;
- wrong permission name `purchase.post`; missing `catalog.alias_noise_words` setting; P07 dependency wording;
- no local Docker → separate Supabase dev/test project, with truncate guards.

Decisions: [ADR-0013](../adr/0013-admin-provisioned-accounts.md), [ADR-0014](../adr/0014-subagents-within-phases.md).

## Files touched
| Path | Change |
|---|---|
| `AGENTS.md` | test command, subagent rule |
| `.github/skills/{rsl-db-migration,rsl-implement-phase,rsl-fresh-deployment,rsl-vendor-switch,rsl-gcp-docker-deployment}/SKILL.md` | subagent note; email removal |
| `docs/adr/0013-*.md`, `docs/adr/0014-*.md`, `docs/adr/README.md` | added / indexed |
| `docs/plan/STATUS.md`, `docs/plan/development-plan.md` | decisions, prerequisites, §8 |
| `docs/plan/phases/phase-{00,01,02,03,04,06,07,09}-*.md` | task changes |
| `docs/spec/{00,02,03,04,05,06,07,08,09,10,11}-*.md` | see below |
| `docs/spec/modules/{catalog,inventory,platform-admin}.md` | account and catalog rules |

## Database changes
None (planned schema only): `rsl_invitations` removed; `rsl_items.base_unit_locked` added; cashier check on `rsl_memberships`.

## Shared files touched (important for parallel lanes)
None.

## Spec / docs updated
Authentication and accounts (05, 09, 11), GST and numbering (02), layering and adapters (03), deferred keys and tables
(04), language and scope (00, 06), shared code (07), test database (08, 10).

## Tests
Documentation only. Checked for leftover references to email, invitations and Docker-only testing.

## Follow-ups / known gaps
Owner prerequisites and open questions are in [STATUS.md](../plan/STATUS.md).
