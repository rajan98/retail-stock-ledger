# 2026-12-31-008: P03 inventory core

- **Type:** feature
- **Phase / task:** P03-T01..T04
- **Author:** Claude via GitHub Copilot (orchestrator and `rsl-builder` subagents)
- **Status:** done

## Summary
Stores now have a stock ledger with weighted-average cost: opening stock, adjustments, physical counts on a phone, a
stock list and item stock cards, plus on-hand figures in the item list and picker. Also delivers the document machinery
purchasing and sales will reuse: numbering, day lock, lifecycle, the GST/total engine and document screens.

## Approach
Serial contract (tables, types, input rules, migrations), then two waves of parallel subagents (tax/numbering/lock and
ledger; document UI/adjustments and stock views/counts), then integration, browser journeys, review and security review.

- `recordStockMovements` is the only stock writer; it locks balances in item order, applies the negative stock policy
  and the whole-quantity rule, and locks base units.
- Counts compare against the stock at the moment each quantity is entered, so sales during counting do not distort them.

### Review fixes
Before the final commit, review found and this change fixes: two overlapping counts could apply one shortage twice (now
refused); sales between counting and saving became false differences (entries now autosave on leaving a field, and a
failed save keeps them); the negative stock policy was checked per line instead of per document; items that stopped
tracking stock were silently skipped; the owner's restricted-view grant was not rechecked when posting; and duplicated
document locking (moved to `core/documents/store-document.ts`). The security review found no vulnerabilities.

## Files touched
| Path | Change |
|---|---|
| `src/core/{tax,numbering,period-lock,documents}/**` | added |
| `src/core/auth/{cost-visibility,ledger-access}.ts`, `src/core/audit/queries.ts` | added/modified |
| `src/core/settings/registry.ts` | modified: invoice number format validation |
| `src/modules/inventory/**` | added |
| `src/components/shared/{document/**,date-range-picker.tsx}`, `src/hooks/use-autosave-draft.ts` | added |
| `src/app/(tenant)/app/[orgSlug]/[storeCode]/stock/**` | added: routes |
| `src/modules/catalog/**`, `…/items/page.tsx` | modified: on hand and low-stock filter, `categoryTree`, unit decimal rule |
| `src/components/layout/nav-config.ts`, `item-combobox.tsx` | modified |
| `scripts/reconcile-stock.ts`, `package.json` (`rsl:reconcile-stock`) | added |
| `tests/helpers/ledger-invariants.ts`, `tests/e2e/{inventory.spec,helpers,catalog.spec}.ts` | added/modified |

## Database changes
`db/migrations/0009_rsl_inventory.sql` (document sequences, day closings, stock movements, balances, adjustments,
counts) and `0010_rsl_inventory_triggers.sql` (`updated_at`, append-only movements, user foreign keys). Applied to the
shared Supabase `rsl` schema.

## Shared files touched (important for parallel lanes)
`src/core/db/schema.ts`, `src/components/layout/nav-config.ts`, `src/core/settings/registry.ts`, `package.json`.

## Spec / docs updated
- `docs/spec/modules/inventory.md`: rules, screens, API, code map
- `docs/spec/02-domain-model.md` §4, §6, §7; `04-database.md` §5.3–5.4; `06-ui-ux.md` §2; `11-…` §5–6
- `docs/spec/07-shared-code-registry.md`
- `docs/plan/STATUS.md`, `docs/plan/phases/phase-03-inventory-core.md` (handoff notes)

## Tests
`pnpm test` (tax rules, WAC, ledger concurrency and policies, numbering under 20 parallel posts, day lock, adjustments,
counts, stock views, tenant isolation and restricted views) and `pnpm test:e2e` (`tests/e2e/inventory.spec.ts`).

## Follow-ups / known gaps
See STATUS.md "Known gaps": dead-stock status (P08), complete-export and day-reconciliation grants, and the GST
credit-note number length (P06).
