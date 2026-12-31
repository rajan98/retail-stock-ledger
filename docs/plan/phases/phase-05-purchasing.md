# P05: Purchasing (stock inward and supplier money)

- **Goal:** replace the per-supplier Excel sheets: purchase bills (shipments), returns, payments with allocation, credit
  notes (scheme/CD/rate diff), deposits.
- **Depends on:** P04 · **Parallel:** ∥ P06 (window W2, see [development-plan.md §3, §5](../development-plan.md))
- **Read first:** [modules/purchasing.md](../../spec/modules/purchasing.md), [01-legacy-ledger-analysis.md](../../spec/01-legacy-ledger-analysis.md), [02-domain-model.md §4–6](../../spec/02-domain-model.md)
- **Owned paths:** `src/modules/purchasing`, `src/core/tax/allocation.ts`, `src/app/(tenant)/app/[orgSlug]/[storeCode]/purchases/**`,
  `…/suppliers/{payments,credit-notes,deposits}/**`. Shared additive edits: `nav-config.ts`, `permissions.ts` (if needed), party page tabs.

## Tasks

### P05-T01 Purchase bill drafts and editor
Schemas `rsl_purchase_bills`, `rsl_purchase_bill_lines`. Draft save/update/delete with optimistic `version`. Bill editor using
`DocumentLinesEditor` (purchase column set), supplier-preferred alias search, paste supplier text → alias, inclusive/exclusive
toggle, bill discount, other charges, round-off vs supplier total check, rate deviation and duplicate warnings, autosave.

### P05-T02 Posting and cancelling bills
`allocateBillLevelAmounts()` (landed cost, unit tested), `postPurchaseBill` (sequence per [purchasing.md §2.1 rule 8](../../spec/modules/purchasing.md)),
`cancelPurchaseBill`. Register `purchase_bill` in the settlement target registry. Bill view page with ledger effects and audit tabs.
Integration tests: stock + WAC + payable + price history + aliases. Cancel reverses all. Invariants.

### P05-T03 Supplier payments
Schema `rsl_supplier_payments`. Create with `AllocationGrid` (FIFO default), optional CD → linked credit note, cheque fields
and `updateChequeStatus` (bounced → cancel with reversal). "Pay now" on the bill. Payments list and view.

### P05-T04 Credit notes, deposits, returns, supplier page
Schemas `rsl_supplier_credit_notes`, `rsl_supplier_deposits`, `rsl_purchase_returns` (+ lines). Services and screens. The supplier
page tabs Bills · Payments · Credit notes · Returns · Deposits are filled. The supplier list shows balance and overdue.

## Acceptance criteria
- [ ] Recreate 3 representative legacy bills (exclusive GST, inclusive-rate bill, bill with scheme discount + round-off).
      Totals match the supplier's printed totals to the rupee.
- [ ] A lump-sum payment allocated FIFO across 4 bills + CD credit note → all bills marked paid. The statement equals what the Excel shows as "cleared".
- [ ] A security deposit does not change the payable balance.
- [ ] E2E journeys 3 and 6 pass.

## Docs to update
modules/purchasing (code map), 04-database, 07 registry, 06-ui-ux (if screens deviate), STATUS, change records, CHANGELOG.

## Handoff notes
_(fill at end)_
