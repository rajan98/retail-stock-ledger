# Module: Parties and party ledger

**Folder:** `src/modules/parties` · **Phase:** 04 · **Level:** parties are org-level, ledger entries are store-level

## 1. Purpose
Suppliers and customers (including the walk-in "flying" customer), the **party ledger** (only writer), the
**settlement engine** (allocation of payments and credits to bills and sales), opening balances, statements and aging.

## 2. Business rules
1. **Suppliers:** name unique per org, code `SUP-0001` generated per org. GSTIN is validated (15 chars, state code =
   first 2 digits → auto-fills `state_code`). `payment_terms_days` sets the bill due date. `lead_time_days` feeds reorder
   suggestions. Deactivated, never deleted.
2. **Customers:**
   - Each org has exactly **one walk-in customer** (`is_walk_in=true`, name "Walk-in Customer", code `WALK-IN`). It is
     created automatically on first use by `getWalkInCustomer(ctx)` (insert-if-missing, guarded by a unique partial index
     on `(org_id) where is_walk_in`). It cannot be edited (except its display name), deactivated, or given credit.
   - Named customers: name required, code `CUS-0001`. Phone is optional but unique per org when given (spaces and
     hyphens are removed; `+91` and bare numbers count as different). Types: `retail | contractor | painter | business`.
   - Credit (khata) requires `credit_enabled=true` on the customer; turning it on or changing the limit needs
     entitlement `sales.customer_credit`. `credit_limit` null = unlimited; turning credit off clears the limit.
   - Quick-add from POS: name + phone only.
3. **Party ledger** (`postPartyLedger`): sign convention per [02-domain-model.md](../02-domain-model.md) §5. Every entry has
   `store_id`. Balances can be viewed per store or org-wide. Walk-in customer entries are rejected by the function.
4. **Opening balances** (`rsl_party_opening_balances`, doc type `opening_balance`): one active per party per store, dated
   at go-live, saved and posted in one step (`saveAndPostOpeningBalances`). Supplier: payable → credit, advance → debit.
   Customer: receivable → debit, advance → credit. A payable or receivable balance is an **open settlement target**
   (`target_doc_type='opening_balance'`); an advance is not (status `paid`, balance due 0). Cancelled balances keep their
   `balance_due`, so queries filter `status = 'posted'`. Cancelling is blocked while active settlements exist. The
   one-per-party rule also counts an internal balance hidden from the viewer.
5. **Settlements** (`allocateSettlement`):
   - Input: a source document (its whole amount; available = amount − already allocated) and targets with amounts, or
     `'fifo'` (oldest due date first, then doc date).
   - Validations: same party, same store, same entry visibility, amount ≤ target balance due, amount ≤ source
     unallocated, target posted. The caller locks its source document and checks the day lock and restricted access.
   - Updates the target's `paid_total`, `balance_due` and `payment_status` in the same transaction.
   - `voidSettlementsForSource` reverses this on cancel. A target cannot be cancelled while active settlements exist
     (the user must void or re-allocate first, or the cancel flow does it automatically with confirmation).
   - Targets are registered in `SETTLEMENT_TARGETS` (`opening_balance` now; P05 adds `purchase_bill`, P06 `sale`).
6. **Statement:** chronological ledger entries with a running balance, date filter, opening balance at the start date,
   and printable output. **Aging:** buckets of unpaid targets by due date (or doc date).

## 3. Tables
`rsl_suppliers`, `rsl_customers`, `rsl_party_opening_balances`, `rsl_party_ledger_entries`, `rsl_settlements`.

## 4. Screens and routes
| Route | Screen |
|---|---|
| `suppliers`, `suppliers/new`, `suppliers/[id]` | Supplier list (balance and overdue columns) and party page: balance, aging, unallocated credit; tabs Statement (printable, date range, defaults to the financial year) · Bills · Payments · Credit notes · Returns · Deposits · Details |
| `customers`, `customers/new`, `customers/[id]` | Customer list (balance, overdue) and party page (Statement · Sales · Receipts · Returns · Details) |
| `parties/opening-balances` | Opening balance entry and list with cancel (`org.settings.manage`) |

Bills/payments tabs are filled in by Phases 05/06. Overdue counts from the due date, or the document date when there is
none. Balances are per current store. Nav: Customers (Sell), Suppliers (Buy), Opening balances (Money).

## 5. Public API
`createSupplier`, `updateSupplier`, `setSupplierActive`, `quickAddSupplier`, `createCustomer`, `updateCustomer`,
`setCustomerActive`, `quickAddCustomer`, `getWalkInCustomer`, `updateWalkInCustomer`, `postPartyLedger`,
`reversePartyLedgerForDocument`, `allocateSettlement`, `voidSettlementsForSource`, `listOpenTargets`,
`getPartyBalance`, `getPartyBalances`, `getPartyStatement`, `getAging`, `getPartyFigures`,
`saveAndPostOpeningBalances`, `cancelOpeningBalance`, list and search queries, actions and screens.

## 6. Permissions
`party.read`, `supplier.write`, `customer.write`. Opening balances: `org.settings.manage`.

## 7. Code map
| Concern | File |
|---|---|
| Tables | `src/modules/parties/schema.ts` |
| Ledger writer | `src/modules/parties/ledger.ts` |
| Settlement engine | `src/modules/parties/settlements.ts` |
| Supplier, customer and opening balance services | `src/modules/parties/service/{suppliers,customers,opening-balances}.ts` |
| Balances, statements, aging | `src/modules/parties/queries/{balances,statements,aging}.ts` |
| Actions | `src/modules/parties/{supplier-actions,customer-actions,opening-balance-actions}.ts` |
| UI | `src/modules/parties/components/{masters,party,opening}/`, shared `party-combobox.tsx`, `payment-split-input.tsx`, `allocation-grid.tsx` |
| Routes | `src/app/(tenant)/app/[orgSlug]/[storeCode]/{suppliers,customers,parties}/**` |
| Browser journeys | `tests/e2e/parties.spec.ts` |
