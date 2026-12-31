# Module: Sales and invoicing

**Folder:** `src/modules/sales` · **Phase:** 06 · **Level:** store

## 1. Purpose
Fast counter sales (bill-wise GST invoices), an end-of-day **daily summary** mode, split payments, walk-in ("flying")
and named customers, customer credit (khata) with limits, sales returns, customer receipts, printing (A4 and thermal)
and WhatsApp sharing.

## 2. Business rules

### 2.1 Sale invoice (`sale_type='invoice'`)
1. Customer defaults to the org's **walk-in customer**. Optional `customer_name_snapshot`/`customer_phone_snapshot` are
   printed without creating a customer. For B2B, choose a named customer with a GSTIN → place of supply = customer state.
2. Lines: item, qty (decimals if the unit allows them), unit (base or conversion), unit price (default = store selling price, tax
   inclusive per `price_includes_tax`), discount %/amount. GST snapshot from the item.
3. **Price guards:** a discount above `sales.max_discount_pct_without_override` or a price below `min_selling_price` needs
   `sale.discount_override` (the UI asks a manager to confirm with their own session in v1, i.e. the manager must post).
4. Totals via `computeDocumentTotals()`, round-off per `sales.round_off`. `invoice_kind` = `tax_invoice` (regular store)
   or `bill_of_supply` (composition/unregistered).
5. **Payments** (`rsl_sale_payments`): any mix of `cash | upi | card | bank_transfer | cheque | credit`. Σ payments must equal
   `grand_total`. `credit` is allowed only for named customers with credit enabled, and within the `credit_limit` unless the user has
   `sale.credit_override`. Walk-in = no credit.
6. **Post** (one transaction): `assertDateOpen` → number (`INV`, ≤ 16 chars) → stock movements `sale` at current avg cost
   (negative stock policy applies) → set `unit_cost_snapshot`, `cogs_amount`, `profit_amount` per line and `cogs_total`,
   `gross_profit` on the header → for named customers, party ledger debit `grand_total` + credit for each non-credit payment,
   each settled against this sale → `paid_total`, `balance_due`, `payment_status` → audit.
7. **Hold** = save a draft (no number, no stock effect). Drafts older than 7 days are listed for cleanup.
8. **Cancel** (`sale.cancel`, open day, no returns linked): reverse stock at the snapshot costs, reverse the ledger, void settlements.

### 2.2 Daily summary (`sale_type='daily_summary'`)
- For stores that do not bill every walk-in sale. One document per date (a warning if one already exists for that date. More are allowed).
- Customer = walk-in. Lines = items with qty sold and an editable unit price. Payments = totals per mode (no credit).
- It posts like an invoice (stock, COGS, GST for reports) but is **not printable as a tax invoice** (prints as an internal summary).

### 2.3 Sales return (credit note `CN`)
- Linked to a sale (recommended, limited to sold qty − already returned) or unlinked (walk-in, needs `sale.return`).
- Stock in at the **original `unit_cost_snapshot`** (unlinked: current avg). `restock=false` for damaged returns →
  stock in, then an automatic `adjustment_out` (damage), so value is tracked correctly.
- Refund modes: `cash | upi | bank_transfer` (money out), `adjust_due` (reduces the customer balance and is settled against open sales),
  `store_credit` (customer advance).
- Cashiers can only return same-day sales.

### 2.4 Customer receipt
- Named customer, amount, mode, reference → party ledger credit → `AllocationGrid` FIFO to open sales and opening
  balances. The unallocated part = advance.

### 2.5 Printing and sharing
- Print routes render `InvoiceTemplate` in `PrintLayout` (A4 or 58/80 mm thermal). Required GST invoice fields are in
  [06-ui-ux.md](../06-ui-ux.md) §6.
- **Share on WhatsApp:** `createShareLink(saleId)` → `rsl_invoice_share_links` token → URL `NEXT_PUBLIC_SITE_URL/i/<token>` →
  opens `https://wa.me/<phone>?text=<message with link>`. The public page is read-only and rate-limited, and the link expires per setting.

## 3. Tables
`rsl_sales`, `rsl_sale_lines`, `rsl_sale_payments`, `rsl_sale_returns`, `rsl_sale_return_lines`,
`rsl_customer_receipts`, `rsl_invoice_share_links` (+ `rsl_settlements`, ledgers).

## 4. Screens and routes
| Route | Screen |
|---|---|
| `sales/new` | POS ([06-ui-ux.md](../06-ui-ux.md) §5.1) |
| `sales/daily-summary/new` | Daily summary grid |
| `sales` | Sales list (filters: date, type, customer, payment status, mode, cashier) |
| `sales/[id]`, `sales/[id]/print?format=a4\|thermal` | View, print, share, return, cancel |
| `sales/held` | Held drafts |
| `sales/returns` (+ new/[id]) | Returns |
| `customers/receipts` (+ new/[id]) | Receipts |
| `/i/[token]` | Public invoice view |

## 5. Public API
`saveSaleDraft`, `postSale`, `cancelSale`, `postDailySummary`, `createSaleReturn`, `postSaleReturn`, `cancelSaleReturn`,
`createCustomerReceipt`, `cancelCustomerReceipt`, `createShareLink`, `revokeShareLink`, queries `listSales`, `getSale`,
`getOpenSalesForCustomer`, `getPublicInvoice`.

## 6. Permissions and entitlements
`sale.read`, `sale.create`, `sale.discount_override`, `sale.credit_override`, `sale.return`, `sale.cancel`,
`receipt.write`, `cost.view` (profit columns). Entitlements: `sales.customer_credit`, `sales.gst_invoice`, `sales.daily_summary`.

## 7. Code map
| Concern | File |
|---|---|
| Tables | `src/modules/sales/schema.ts` |
| Sale lifecycle | `src/modules/sales/service/sales.ts` |
| Daily summary | `src/modules/sales/service/daily-summary.ts` |
| Returns | `src/modules/sales/service/returns.ts` |
| Receipts | `src/modules/sales/service/receipts.ts` |
| Share links | `src/modules/sales/service/share-links.ts` |
| POS UI | `src/modules/sales/components/pos/*` |
| Print | `src/components/shared/print/*`, routes `…/sales/[id]/print`, `src/app/i/[token]` |
