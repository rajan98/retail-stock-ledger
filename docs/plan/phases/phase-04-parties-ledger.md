# P04: Parties and party ledger

- **Goal:** suppliers, customers (walk-in + named with credit), the party ledger, the settlement engine, opening
  balances, statements and aging, ready for purchasing and sales to plug into.
- **Depends on:** P03 · **Parallel:** no (P05 ∥ P06 starts after this merges)
- **Read first:** [modules/parties-and-ledger.md](../../spec/modules/parties-and-ledger.md), [02-domain-model.md §5](../../spec/02-domain-model.md)
- **Owned paths:** `src/modules/parties`, `src/components/shared/{party-combobox.tsx,payment-split-input.tsx,allocation-grid.tsx}`,
  `src/app/(tenant)/app/[orgSlug]/[storeCode]/{suppliers,customers,parties}`

## Tasks

### P04-T01 Supplier and customer masters
Schemas `rsl_suppliers`, `rsl_customers` (unique partial index for one walk-in per org, phone unique when present). GSTIN
validation + state auto-fill. Add the deferred `supplier_id` foreign keys on catalog tables (custom migration).
`getWalkInCustomer()` (insert if missing). `quickAddCustomer()`. Lists, forms,
`SupplierCombobox`/`CustomerCombobox` (with quick-add).

### P04-T02 Ledger, settlements, opening balances
Schemas `rsl_party_ledger_entries` (+ append-only trigger), `rsl_settlements`, `rsl_party_opening_balances`.
`postPartyLedger`, `reversePartyLedgerForDocument`, `allocateSettlement` (manual + FIFO), `voidSettlementsForSource`,
`postOpeningBalance`/`cancelOpeningBalance`. The target update logic is generic over a **target registry**
(`purchase_bill`, `sale`, `opening_balance`). P04 implements `opening_balance`, and P05/P06 register their tables. Extend
`assertLedgerInvariants` with party checks. Integration tests: FIFO allocation, partial, over-allocation rejected, void.

### P04-T03 Statements, aging, party pages, money components
`getPartyBalance`, `getPartyStatement` (running balance, opening at the start date), `getAging`. Party page shells with
Statement and Details tabs (other tabs show "available after Purchasing/Sales"). Opening balances grid screen.
Shared `PaymentSplitInput` and `AllocationGrid` components (with component tests).

## Acceptance criteria
- [x] Opening balance payable for a supplier → statement shows it → aging bucket is correct.
- [x] Walk-in customer is unique per org and cannot receive ledger entries (rejected by `postPartyLedger`).
- [x] Settlement engine handles FIFO across opening balance targets. Invariants hold. (A store has one opening balance
      per party, so FIFO over several documents is tested with a temporary bills table.)

## Docs to update
modules/parties-and-ledger, 02-domain-model (if refined), 04-database, 07 registry, STATUS, change records, CHANGELOG.

## Handoff notes
**Built:** suppliers, customers (walk-in, credit), party ledger, settlement engine, opening balances, statements, aging,
party pages, payment split and allocation inputs, party pickers. Code map in
[modules/parties-and-ledger.md §7](../../spec/modules/parties-and-ledger.md#7-code-map).

**For P05 and P06:**
- Register bills and sales in `SETTLEMENT_TARGETS` (settlements and aging use them) and `STATEMENT_DOCUMENTS`
  (statement numbers); add their links and tabs in `components/party/screens.tsx`, and their rows to
  `assertLedgerInvariants`. New target tables need the `balance_due >= 0` and `paid_total <= total` checks.
- Money effects only through `postPartyLedger` / `reversePartyLedgerForDocument`; payments allocate with
  `allocateSettlement` after locking their own row and checking the day lock and `requireLedgerAccess`.
- Pickers: `SupplierCombobox` / `CustomerCombobox` with `search*Action` and `quickAdd*Action`; forms use
  `PaymentSplitInput` and `AllocationGrid` and block submit unless the summary is `valid`.
- Catalog supplier aliases: call `addAlias(ctx, { ..., supplierId, source: "purchase" })`.
