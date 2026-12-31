# P03: Inventory core and document infrastructure

- **Goal:** the stock ledger with WAC, plus the shared document machinery (numbering, period lock, lifecycle, **tax engine**,
  lines editor, totals panel) that purchasing and sales will reuse. Also adjustments, opening stock and counts.
- **Depends on:** P02 · **Parallel:** lane B may continue P09-T01..T03
- **Read first:** [02-domain-model.md](../../spec/02-domain-model.md) (all), [modules/inventory.md](../../spec/modules/inventory.md), ADR-0008, ADR-0009
- **Owned paths:** `src/core/{numbering,period-lock,documents,tax}`, `src/modules/inventory`, `src/components/shared/{document,date-range-picker.tsx}`,
  `src/hooks/use-autosave-draft.ts`, `src/app/(tenant)/app/[orgSlug]/[storeCode]/stock`, `scripts/reconcile-stock.ts`

## Tasks

### P03-T01 Document infrastructure and tax engine
1. `rsl_document_sequences` + `nextDocumentNumber()` (FY aware, row lock, format from setting) + concurrency test.
2. `rsl_day_closings` table + `assertDateOpen()` + `assertDocDateAllowed()`.
3. `core/documents/lifecycle.ts#assertTransition`.
4. `core/tax/gst.ts`: `resolveTaxMode`, `computeLine`, `computeDocumentTotals`, `splitGst`, `inclusiveToTaxable` per
   [02-domain-model.md §6](../../spec/02-domain-model.md). Pure and isomorphic (used in the browser too). **Exhaustive unit tests**
   (exclusive, inclusive, intra, inter, line + bill discount, charges with and without GST, composition, rounding edges, 6-decimal rates).

### P03-T02 Stock ledger
1. Schemas `rsl_stock_movements` (+ append-only trigger), `rsl_stock_balances`.
2. `inventory/wac.ts` (pure, unit tested), `inventory/ledger.ts#recordStockMovements` (ordered locks, negative policy,
   WAC, balance update), `reverseStockForDocument`, `getStockOnHand`, `reconcileBalances` + `scripts/reconcile-stock.ts`.
3. Test helper `assertLedgerInvariants(storeId)` in `tests/helpers/` (stock invariants now. The party part is added in P04).
4. Integration tests: WAC sequences, negative stock policies, parallel outward of the last unit (`block`) → exactly one succeeds, reversal nets to zero.
5. Call `catalog.lockBaseUnits()` from `recordStockMovements` (base unit change block).

### P03-T03 Shared document UI + adjustments + opening stock
1. `DocumentLinesEditor` (column-set driven: item, qty, unit, rate, discount, GST, MRP, computed cells. Keyboard navigation),
   `DocumentTotalsPanel`, `DocumentActionsBar`, `DocumentStatusHeader`, `LedgerEffectsTab`, `AuditTab`, `DateRangePicker`, `useAutosaveDraft`.
2. `rsl_stock_adjustments` + lines. Services draft/post/cancel. Screens list/new/view. Opening stock screen (reason `opening`, cost required).

### P03-T04 Stock views and counts
1. Stock list (`stock`) with status chips and cost columns gated by `cost.view` (`stripCostFields`). Item stock card (`stock/[itemId]`).
2. `rsl_stock_counts` + lines. Create (scope) → count entry (mobile-friendly) → review → post (difference at avg cost, accounting
   for movements since the snapshot).
3. `searchItemsWithStock`: pass it to `ItemCombobox`; add on-hand and low-stock filter to the item list from the route.

## Acceptance criteria
- [x] Opening stock → adjustment out → count → the stock card shows the correct running balance and value. `reconcileBalances` reports no diff.
- [x] Tax engine tests cover every rule in spec 02 §6.
- [x] Numbering is gap-free under 20 parallel posts (test).
- [x] Posting on a closed day (insert a closed `rsl_day_closings` row in the test) → `PERIOD_LOCKED`.

## Docs to update
02-domain-model (if any rule was refined), modules/inventory, 04-database, 07 registry, STATUS, change records, CHANGELOG.

## Handoff notes
**Built:** tax engine, numbering, day lock, lifecycle and document locking; stock ledger with WAC; shared document
screens and lines editor; adjustments, opening stock, counts, stock list and cards. Code map in
[modules/inventory.md §7](../../spec/modules/inventory.md#7-code-map).

**For P04 and later:**
- Post documents like `service/adjustments.ts`: `lockStoreDocument` → `assertTransition` → `assertDocumentVersion` →
  `requireLedgerAccess` → `assertDocDateAllowed` + `assertDateOpen` → `nextDocumentNumber` → ledgers → `recordAudit`
  (with `entryVisibility`), and `entryClassFor(ctx)` when creating.
- Money math only through `core/tax` (`computeDocumentTotals`) and `core/money`.
- Line grids reuse `DocumentLinesEditor` with `lineColumns`; document views reuse the header, actions bar and tabs.
- Stock changes only through `recordStockMovements` / `reverseStockForDocument`.
- P07 day closing must insert the day row if missing, then `SELECT … FOR UPDATE` before summing cash.
