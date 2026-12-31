# P06: Sales and invoicing

- **Goal:** fast counter sales with GST invoices, daily summary, split payments, credit (khata), returns, receipts, printing
  and WhatsApp sharing.
- **Depends on:** P04 · **Parallel:** ∥ P05 (window W2)
- **Read first:** [modules/sales-and-invoicing.md](../../spec/modules/sales-and-invoicing.md), [06-ui-ux.md §5.1, §5.2, §6](../../spec/06-ui-ux.md), [02-domain-model.md](../../spec/02-domain-model.md)
- **Owned paths:** `src/modules/sales`, `src/components/shared/print/**`, `src/hooks/use-hotkeys.ts`, `src/app/i/**`,
  `src/app/(tenant)/app/[orgSlug]/[storeCode]/sales/**`, `…/customers/receipts/**`. Shared additive edits: `nav-config.ts`, customer page tabs.

## Tasks

### P06-T01 Sale service core
Schemas `rsl_sales`, `rsl_sale_lines`, `rsl_sale_payments`. `saveSaleDraft`, `postSale` (stock at avg, COGS/profit snapshots,
named-customer ledger + self-settlement, credit-limit and discount/min-price guards, invoice kind), `cancelSale`. Register
`sale` in the settlement target registry. Integration tests incl. unregistered store (no GST, price not back-calculated),
walk-in credit rejection, credit-limit override, negative stock policy.

### P06-T02 POS screen
`sales/new` per [06-ui-ux.md §5.1](../../spec/06-ui-ux.md): keyboard flow (`useHotkeys`), `ItemCombobox`, lines, customer
(walk-in snapshot, pick, quick-add), `PaymentSplitInput` with cash tendered/change, hold/resume (`sales/held`), post and print.

### P06-T03 Printing and sharing
`PrintLayout` (A4, 80 mm, 58 mm) + `InvoiceTemplate` (tax invoice / bill of supply, all mandatory fields, amount in words).
`rsl_invoice_share_links`, `createShareLink`/`revokeShareLink`, public `/i/[token]` (rate-limited, noindex, expiry), WhatsApp deep link.

### P06-T04 Daily summary
`sales/daily-summary/new` grid (listed items, brand/category filters, qty and price inputs, payment totals by mode). `postDailySummary`.
Internal summary print.

### P06-T05 Returns, receipts, customer page
Schemas `rsl_sale_returns` (+ lines), `rsl_customer_receipts`. Returns (linked/unlinked, restock vs damage, refund modes,
cashier same-day rule). Receipts with `AllocationGrid`. Customer page tabs Sales · Receipts · Returns. Sales list with filters.

## Acceptance criteria
- [ ] A 10-line walk-in sale is entered with keyboard only in < 60 s (manual check). Post + thermal print works in Chrome.
- [ ] Credit sale → receipt → balance 0. Sale return at snapshot cost restores WAC correctly (test).
- [ ] The tax invoice contains every field listed in spec 06 §6 (checklist in the change record).
- [ ] E2E journeys 4, 5 and 8 pass.

## Docs to update
modules/sales-and-invoicing, 06-ui-ux, 04-database, 07 registry, STATUS, change records, CHANGELOG.

## Handoff notes
_(fill at end)_
