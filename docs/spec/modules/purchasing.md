# Module: Purchasing (stock inward and supplier money)

**Folder:** `src/modules/purchasing` · **Phase:** 05 · **Level:** store

## 1. Purpose
Record shipments as **purchase bills**, returns to suppliers, supplier payments (partial and lump sum, allocated to bills),
supplier credit notes (scheme, rate difference, cash discount), and security deposits. Together these replace the
per-supplier Excel sheets.

## 2. Business rules

### 2.1 Purchase bill
1. Header: supplier, supplier bill number (unique per store + supplier among non-cancelled), supplier bill date,
   received date (default today), due date (= bill date + supplier terms, editable), `prices_include_tax`, notes, attachment.
2. `tax_mode` comes from `resolveTaxMode(store.state_code, supplier.state_code)`. It can be overridden with a reason.
3. Lines: item (via `ItemCombobox`, which prefers this supplier's aliases), the supplier's text kept in `description_snapshot`,
   qty, free qty, unit (base or a conversion), rate, discount %/amount, GST % (default from item), MRP (optional).
4. Totals come **only** from `computeDocumentTotals()`. Bill-level discount and other charges (freight/loading, with an
   optional GST rate) are allocated to lines with `allocateBillLevelAmounts()` to get `landed_unit_cost`.
5. Round-off is entered to match the supplier's bill (the UI shows the difference between the computed and supplier total, which must be within ±₹5 or it warns).
6. **Rate deviation warning:** |rate − last purchase rate| / last > `purchase.rate_deviation_warn_pct`.
7. **Duplicate guard:** the same supplier + bill number, or the same supplier + date + total → warning.
8. **Post** (one transaction): `assertDateOpen` → number (`PB`) → stock movements (`purchase`, qty = base qty + free
   qty × factor, cost = landed unit cost, with free qty diluting the cost) → party ledger credit `grand_total` →
   price history (purchase rate per base unit, MRP if changed) → new supplier aliases → audit → status posted.
   Payment status starts `unpaid`.
9. **Cancel:** only if there are no active settlements (or the user confirms auto-void), there is no purchase return linked, and the
   day is open → reverse stock (blocked when it would make stock negative under the `block` policy) → reverse ledger → audit.
10. "Pay now" on the bill form creates a supplier payment allocated to this bill in the same transaction.

### 2.2 Purchase return (debit note)
- Optionally linked to a bill (then lines are limited to bill lines and qty ≤ purchased − already returned).
- Cost out = the linked line's landed unit cost, else the current avg. Tax follows the original line's GST.
- Party ledger **debit** `grand_total`. It can be allocated to open bills (default: the linked bill).

### 2.3 Supplier payment
- Modes `cash | upi | bank_transfer | cheque | card | other`. Cheque: number, date, `cheque_status`
  (`pending → cleared | bounced`). A **bounced** cheque = cancel the payment (reversal, with the reason recorded).
- Party ledger **debit** amount. Allocation through `AllocationGrid` (FIFO default). The unallocated part = advance.
- **Discount received (CD)**: an optional field on the payment form → creates a `supplier_credit_note` with `reason_type=cash_discount`,
  allocated to the same bills.

### 2.4 Supplier credit note
- Types: `scheme` (e.g., "₹4 per kg on distemper"), `rate_difference`, `cash_discount`, `damage`, `other`.
- Party ledger **debit** amount. It is allocatable to bills. **No stock or WAC effect** (see [02-domain-model.md](../02-domain-model.md) §4).
- A helper calculator (backlog) suggests scheme amounts from quantities purchased in a period × rate per unit.

### 2.5 Supplier deposit
- Security deposit (e.g., for a tinting machine): amount, mode, purpose and reference. **Not** in the payable balance. It is shown
  separately on the supplier page. A refund records `refunded_amount`/`refunded_date`.

## 3. Tables
`rsl_purchase_bills`, `rsl_purchase_bill_lines`, `rsl_purchase_returns`, `rsl_purchase_return_lines`,
`rsl_supplier_payments`, `rsl_supplier_credit_notes`, `rsl_supplier_deposits` (+ uses `rsl_settlements`, ledgers).

## 4. Screens and routes
| Route | Screen |
|---|---|
| `purchases` | Bill list (supplier, bill no., date, total, paid, balance, status, payment status) |
| `purchases/new`, `purchases/[id]`, `purchases/[id]/edit` (draft only) | Bill editor and view |
| `purchases/returns`, `purchases/returns/new`, `purchases/returns/[id]` | Returns |
| `suppliers/payments`, `suppliers/payments/new`, `suppliers/payments/[id]` | Payments |
| `suppliers/credit-notes` (+ new/[id]) | Credit notes |
| `suppliers/deposits` (+ new/[id]) | Deposits |
| `suppliers/[id]` tabs | Filled with bills, payments, credit notes, returns and deposits |

## 5. Public API
`saveBillDraft`, `postPurchaseBill`, `cancelPurchaseBill`, `deleteBillDraft`, `createPurchaseReturn`, `postPurchaseReturn`,
`cancelPurchaseReturn`, `createSupplierPayment`, `cancelSupplierPayment`, `updateChequeStatus`, `createSupplierCreditNote`,
`cancelSupplierCreditNote`, `createSupplierDeposit`, `refundSupplierDeposit`, queries `listBills`, `getBill`, `getOpenBills`.

## 6. Permissions
`purchase.read`, `purchase.write`, `purchase.cancel`, `supplier_payment.write`, `cost.view`, entitlement `media.attachments` for photos.

## 7. Code map
| Concern | File |
|---|---|
| Tables | `src/modules/purchasing/schema.ts` |
| Bill lifecycle | `src/modules/purchasing/service/bills.ts` |
| Returns | `src/modules/purchasing/service/returns.ts` |
| Payments, credit notes, deposits | `src/modules/purchasing/service/supplier-money.ts` |
| Queries | `src/modules/purchasing/queries.ts` |
| UI | `src/modules/purchasing/components/*` (uses shared `DocumentLinesEditor`, `DocumentTotalsPanel`, `AllocationGrid`, `PaymentSplitInput`) |
| Routes | `src/app/(tenant)/app/[orgSlug]/[storeCode]/purchases/**`, `…/suppliers/payments|credit-notes|deposits/**` |
