# P10: Data import and onboarding

- **Goal:** onboard a new org from spreadsheets in under an hour, and migrate this client's legacy ledger.
- **Depends on:** P02, P03, P04 · **Parallel:** ∥ P07 (window W3)
- **Read first:** [modules/data-import.md](../../spec/modules/data-import.md), [01-legacy-ledger-analysis.md](../../spec/01-legacy-ledger-analysis.md),
  [rsl-client-data-import skill](../../../.github/skills/rsl-client-data-import/SKILL.md)
- **Owned paths:** `src/modules/data-import`, `src/app/(tenant)/app/[orgSlug]/settings/import/**`, `scripts/import/**`

## Tasks

### P10-T01 Wizard foundation
Schema `rsl_import_jobs`. Template column definitions (single source for templates, mapping synonyms and validators), downloadable
templates, client parser (SheetJS CE), wizard steps (upload → map → validate → commit → report), batch protocol (≤ 500 rows).

### P10-T02 Masters import
Items (incl. brands/categories/groups on the fly, aliases, store pricing), suppliers, customers. Idempotent upserts. Error report download.

### P10-T03 Opening data and price history
Opening stock (one `opening` adjustment), opening balances (`rsl_party_opening_balances`), price history (`legacy_import`).
Go-live date guard.

### P10-T04 Legacy ledger extractor
`scripts/import/legacy-ledger-extract.ts` for block-structured supplier sheets (as analyzed in spec 01): outputs
`items_candidates.csv`, `suppliers.csv`, `price_history.csv`, `anomalies.csv` into `data/<client>/out/` (git-ignored).
Validate it **locally** on the client's file. Never commit client data or outputs.

## Acceptance criteria
- [ ] A 2,000-row item file imports in < 2 minutes with a clear error report for bad rows.
- [ ] Re-importing the same file creates no duplicates.
- [ ] The legacy extractor groups the spelling variants listed in spec 01 into single candidates with aliases.
- [ ] E2E journey 9 passes.

## Docs to update
modules/data-import, rsl-client-data-import skill (real-world lessons), 04-database, 07 registry, STATUS, change records, CHANGELOG.

## Handoff notes
_(fill at end)_
