# 02: Domain model and core business rules

This file defines the **concepts and rules shared by all modules**. Module-specific rules live in `modules/*.md`.
Physical tables and columns are in [04-database.md](04-database.md).

## 1. Ownership levels

[Entry visibility](11-restricted-access-and-store-profiles.md) limits disclosure within these ownership levels.
Apply §9 invariants to complete records, never filtered subtotals. A return or reversal inherits the original visibility.

| Level | Owns |
|---|---|
| **Platform** | Users (global identity), organizations, entitlements, system units |
| **Organization** | Stores, memberships, catalog (brands, categories, item groups, items, aliases, unit conversions), suppliers, customers (including the walk-in customer), expense categories, org settings |
| **Store** | Store item settings (selling price, reorder level), stock balances and movements, all transactional documents (purchases, sales, returns, payments, receipts, credit notes, deposits, adjustments, counts, expenses, day closings), document sequences, store settings |

The catalog and parties are **org-level**, so Purnima Hardware and Purnima Electronics share suppliers and item
definitions. Each store has its own stock, prices and transactions. Party balances are kept per store and can be
viewed consolidated at org level.

## 2. Entity overview

```mermaid
erDiagram
  ORGANIZATION ||--o{ STORE : has
  ORGANIZATION ||--o{ MEMBERSHIP : has
  USER ||--o{ MEMBERSHIP : has
  MEMBERSHIP ||--o{ MEMBERSHIP_STORE : "limited to"
  ORGANIZATION ||--o{ ITEM : catalogs
  BRAND ||--o{ ITEM : brands
  CATEGORY ||--o{ ITEM : classifies
  ITEM_GROUP ||--o{ ITEM : groups
  ITEM ||--o{ ITEM_ALIAS : "also known as"
  ITEM ||--o{ STORE_ITEM : "priced per store"
  STORE ||--o{ STOCK_BALANCE : holds
  ITEM ||--o{ STOCK_MOVEMENT : moves
  ORGANIZATION ||--o{ SUPPLIER : has
  ORGANIZATION ||--o{ CUSTOMER : has
  SUPPLIER ||--o{ PURCHASE_BILL : issues
  PURCHASE_BILL ||--|{ PURCHASE_BILL_LINE : contains
  SUPPLIER ||--o{ SUPPLIER_PAYMENT : receives
  SUPPLIER ||--o{ SUPPLIER_CREDIT_NOTE : gives
  SUPPLIER ||--o{ PURCHASE_RETURN : receives
  SUPPLIER ||--o{ SUPPLIER_DEPOSIT : holds
  CUSTOMER ||--o{ SALE : buys
  SALE ||--|{ SALE_LINE : contains
  SALE ||--o{ SALE_PAYMENT : "paid by"
  CUSTOMER ||--o{ CUSTOMER_RECEIPT : pays
  SALE ||--o{ SALE_RETURN : "returned via"
  STORE ||--o{ EXPENSE : incurs
  STORE ||--o{ DAY_CLOSING : closes
  PARTY_LEDGER_ENTRY }o--|| SUPPLIER : "for (party_type=supplier)"
  PARTY_LEDGER_ENTRY }o--|| CUSTOMER : "for (party_type=customer)"
  SETTLEMENT }o--|| PURCHASE_BILL : "settles"
  SETTLEMENT }o--|| SALE : "settles"
```

## 3. Documents

Every business transaction is a **document** with a header and (usually) lines.

| Doc type key | Document | Module | Stock effect | Party ledger effect | Number prefix (default) |
|---|---|---|---|---|---|
| `opening_stock` | Opening stock | inventory | + in | – | `OS` |
| `stock_adjustment` | Stock adjustment | inventory | ± | – | `ADJ` |
| `stock_count` | Physical stock count | inventory | ± (difference) | – | `SC` |
| `opening_balance` | Party opening balance | parties | – | supplier credit / customer debit | `OB` |
| `purchase_bill` | Purchase bill (stock inward) | purchasing | + in | supplier **credit** | `PB` |
| `purchase_return` | Purchase return / debit note | purchasing | − out | supplier **debit** | `PR` |
| `supplier_payment` | Supplier payment | purchasing | – | supplier **debit** | `SP` |
| `supplier_credit_note` | Supplier credit note (scheme/CD/rate diff) | purchasing | – | supplier **debit** | `SCN` |
| `supplier_deposit` | Supplier security deposit | purchasing | – | – (tracked separately) | `SD` |
| `sale` | Sale invoice | sales | − out | customer **debit** (named customers only) | `INV` |
| `daily_summary` | End-of-day sales summary (stored in `rsl_sales` with `sale_type='daily_summary'`) | sales | − out | – (walk-in) | `DS` |
| `sale_return` | Sales return / credit note | sales | + in | customer **credit** | `CN` |
| `customer_receipt` | Customer receipt | sales | – | customer **credit** | `RC` |
| `expense` | Expense | cash | – | – | `EXP` |

### 3.1 Lifecycle

```
draft ──post──▶ posted ──cancel──▶ cancelled
  │
  └─delete (hard delete allowed only for drafts)
```

- **Draft**: editable, no ledger effects, no number (or a temporary `DRAFT-…` label). Used for "hold bill" and partially entered purchase bills.
- **Post**: one DB transaction that (1) validates, (2) recomputes totals with the shared tax engine, (3) assigns the
  next document number, (4) writes stock movements, (5) writes party ledger entries, (6) updates settlements and cached
  payment status, (7) records price history, (8) writes an audit log entry, (9) sets `status='posted'`.
- **Cancel**: allowed only with the `*.cancel` permission and only if the business date is open (see §8). It writes reversal
  stock movements and party ledger entries, voids settlements, and sets `status='cancelled'`, `cancelled_at` and `cancel_reason`.
  A document cannot be cancelled if a later document depends on it (e.g., a sale return exists for a sale). Cancel the dependent one first.
- POS sales are created and posted in one step. "Hold" saves a draft.

## 4. Stock ledger and costing

- `rsl_stock_movements` is the **source of truth**. `rsl_stock_balances` is a cache maintained in the same transaction.
- All quantities in movements are in the item's **base unit**: `base_qty = qty × conversion_factor`.
- Each movement stores `qty_in` or `qty_out` (one of them > 0), `unit_cost` and `value` (= base qty × unit cost).
- **Valuation: Weighted Average Cost (WAC)**, per store per item ([ADR-0008](../adr/0008-append-only-ledgers-and-wac.md)):
  - On **inward with cost** (purchase, opening, positive adjustment at a given cost):
    `new_avg = (old_qty × old_avg + in_qty × in_cost) / (old_qty + in_qty)` when `old_qty > 0`. Otherwise `new_avg = in_cost`.
  - On **outward** (sale, purchase return, negative adjustment): `unit_cost = current avg`. Avg is unchanged.
  - **Sale return** inward uses the **original sale line's `unit_cost_snapshot`**, not the current avg.
  - **Purchase return** outward uses the original bill line's landed unit cost when it is linked. Otherwise it uses the current avg.
  - **Reversal** of a document writes mirror movements with the original unit costs. Avg is recomputed with the same
    formula. Reversing an inward keeps the current avg when no stock remains, or when removing the original cost would
    make it negative.
- **Landed unit cost** of a purchase line = (line taxable value after line discount + share of bill-level charges −
  share of bill-level discount, allocated by taxable value) ÷ base qty. **If the store is not a regular GST dealer**
  (composition/unregistered), the non-claimable GST is **added** to the landed cost.
- Supplier credit notes received **later** (schemes, rate difference) do **not** change historical WAC. They are
  reported as purchase discounts in profit reports (a simplification. Documented so nobody "fixes" it silently.)
- **Negative stock policy** (store setting `inventory.negative_stock_policy`: `block` | `warn` | `allow`, default `warn`):
  `block` rejects posting, `warn` asks for confirmation, `allow` posts silently. When stock is negative, the next
  inward resets avg to the inward cost.
- **Concurrency**: posting locks the affected `rsl_stock_balances` rows with `SELECT … FOR UPDATE`, **ordered by item_id**
  to avoid deadlocks. Missing balance rows are created with `INSERT … ON CONFLICT DO NOTHING` first.
- **Reconciliation**: `inventory.reconcileBalances(storeId)` rebuilds balances from movements and reports differences
  (a script plus an admin action). Run it after incidents and in tests.

## 5. Party ledger and settlements

- `rsl_party_ledger_entries`: one row per money effect. Columns `debit` and `credit` (both ≥ 0, exactly one > 0),
  `party_type` (`supplier` | `customer`), `party_id`, `store_id`, `entry_date`, `doc_type`, `doc_id`.
- **Sign convention (store's books):**
  - Supplier: bill → **credit** (we owe more). Payment, return or credit note → **debit**. **Payable = Σcredit − Σdebit.**
  - Customer: credit sale → **debit** (they owe). Receipt or return → **credit**. **Receivable = Σdebit − Σcredit.**
  - A negative payable or receivable means an **advance**.
- **Walk-in customer sales never touch the party ledger.** They must be fully paid at the time of sale.
- Named-customer sale: the ledger gets a debit for `grand_total` and a credit for each non-credit payment made at sale
  time, so the statement shows both. The difference stays due.
- **Settlements** (`rsl_settlements`) link a *source* (supplier payment, supplier credit note, purchase return,
  customer receipt, sale return, or a sale-time payment) to a *target* (purchase bill or sale) with an amount.
  - Default allocation is **FIFO** (oldest open target first). The user can allocate manually.
  - The unallocated part of a source remains an **advance** and can be allocated later.
  - The cached `paid_total`, `balance_due` and `payment_status` (`unpaid` | `partial` | `paid`) on bills and sales are
    updated by the same shared function `allocateSettlement()` / `voidSettlementsForSource()`.
- **Aging** buckets (by due date, or by doc date when there is no due date): `0–30`, `31–60`, `61–90`, `90+` days.

## 6. Tax (GST) rules (implemented once in `src/core/tax/`)

- Each **store** has `gst_registration_type`: `regular` | `composition` | `unregistered`, plus `state_code` and `gstin`.
- **Tax mode** of a document: `intra` (CGST + SGST, half each) when the party's state = the store's state, or the party
  has no state; otherwise `inter` (IGST).
- **Line computation** (all with Decimal, rounding HALF-UP to 2 decimals at the line level):
  - exclusive price: `gross = qty × rate`. `discount = gross × disc% + disc_amount`. `taxable = gross − discount`.
    `tax = taxable × gst/100`.
  - inclusive price: `gross_incl = qty × rate`. `net_incl = gross_incl − discount`. `taxable = net_incl / (1 + gst/100)`,
    rounded, and `tax = net_incl − taxable`, so the line total is exactly the price (₹100 at 18% stays ₹100.00).
  - Intra: `cgst = round(tax/2)`, `sgst = tax − cgst`. Inter: `igst = tax`.
  - `line_total = taxable + tax`.
- **Document totals** = sums of lines + `other_charges` (amounts before GST, taxable at a chosen rate or non-taxable, per
  charge type) − bill-level discount + `round_off`. The bill-level discount is in the same price basis as the rates and is
  allocated to lines by value before tax (`allocateBillLevelAmounts`: shares round down, the remainder goes to the last
  line with a value).
- **Round-off**: sales round to the nearest ₹1 by default (store setting `sales.round_off`). Purchases take the round-off
  as entered from the supplier bill.
- **GST is optional per store.** The registration type is chosen when the store is created. `regular` and `composition`
  need a GSTIN; `unregistered` does not. A change applies to new documents only.
- **Composition / unregistered stores**: sales carry **no GST**. The engine treats the sale GST rate as 0, so the entered
  price is the final price and is never back-calculated. The invoice title is "Bill of Supply". Purchase GST
  is added to cost. Sales screens and prints hide GST fields, and the GST summary report is not offered.
- GST rates are **data, not code**. The item holds the current rate. Every line snapshots `gst_rate` and `hsn_code`.
  Changing an item's rate never changes posted documents.
- The engine also exposes the price-entry conversions used by POS (selling price incl. tax ↔ taxable).

## 7. Document numbering

- Per **store × doc type × financial year**, stored in `rsl_document_sequences`, incremented with `SELECT … FOR UPDATE`
  inside the posting transaction (gap-free for posted docs. Cancelled docs keep their numbers).
- Format: `{store.doc_prefix}/{doc_prefix}/{FY}/{seq padded to 5}` e.g. `PH/PB/26-27/00042`. A GST invoice number
  must be ≤ 16 characters, so the default sale format is `{prefix}{fy2}-{seq5}` (e.g. `PH2627-00042`).
  The sale format is configurable per store and must contain a sequence and the year.
- The compact format applies only to `sale`. `daily_summary` and all other types use the general format, so numbers
  never collide within `rsl_sales`.
- FY = 1 April – 31 March, label `2026-27`, computed from the document's business date.

## 8. Business dates and period locking

- Every document has a `business date` (e.g., `sale_date`, `bill_date`) in the **store's timezone** (default `Asia/Kolkata`).
  Timestamps (`created_at`, `posted_at`) are stored as `timestamptz` UTC.
- When a **day closing** exists for (store, date) with status `closed`, no document dated that day can be posted or
  cancelled. Owners and admins can **reopen** the day (audited). This is enforced by the shared `assertDateOpen()`.
- Date validation: documents cannot be dated more than 1 day in the future. Back-dating beyond the setting
  `documents.max_backdate_days` (default 365) needs the `documents.backdate` permission.

## 9. Invariants (tested in integration tests)

1. For every (store, item): `rsl_stock_balances.qty_on_hand = Σ(qty_in − qty_out)` of its movements.
2. For every posted document with stock effect: Σ movement base qty = Σ line base qty (+ free qty).
3. For every party: the balance shown = Σ ledger entries. For every bill or sale: `paid_total = Σ active settlements`.
4. A cancelled document's movements and ledger entries net to zero.
5. No tenant query returns rows of another org (tenant isolation test suite).
6. Document numbers are unique per (store, doc type, FY).
