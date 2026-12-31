# Module: Analytics, dashboards and reports

**Folder:** `src/modules/analytics` · **Phase:** 08 · **Level:** store, org (consolidated), platform

## 1. Purpose
Turn the ledgers into decisions: what sells, what earns, what is stuck, who owes, whom we owe, and what to reorder.

## 2. Rules
Apply [Spec 11](../11-restricted-access-and-store-profiles.md) before computing widgets, drill-downs and exports.
All stores never implies all entries. Only complete reports can be used for filing. Store profiles order cards after access checks.

1. **Read-only.** Analytics never writes business data. All queries live in `src/modules/analytics/queries/*.ts`,
   use `scopeStore`/`scopeOrg`, and respect `cost.view` (cost, profit and stock value are hidden otherwise).
2. Source of truth: posted documents and ledgers. Cancelled documents are excluded (their reversals net to zero).
3. Date filters use **business dates**. Default range = this month. Presets: today, yesterday, last 7 days, this
   month, last month, this FY, custom.
4. Every report has: filters in the URL (nuqs), summary cards, a table (`DataTable`), an optional chart, and `ExportButton` (CSV/XLSX
   generated client-side from the same query endpoint, ≤ 50k rows, otherwise narrow the filter).
5. Performance: indexed queries first. If a report exceeds its budget on the Phase 11 load dataset, add a summary
   table maintained by posting code (e.g., `rsl_daily_item_sales`) through an ADR. No materialized views without an ADR.

## 3. Dashboards

### 3.1 Store dashboard (`/app/[org]/[store]`)
| Widget | Definition |
|---|---|
| Today's sales | Σ `grand_total` of posted sales (invoice + daily summary) for today. The comparison is the same weekday last week |
| Bills today / avg bill value | count of invoices, sales ÷ count |
| Gross profit today / this month* | Σ `gross_profit`. Margin % = GP ÷ taxable |
| Payment mode split | Σ sale payments by mode (today) |
| Expected cash in drawer | `getDayCashSummary` |
| Receivables | Σ customer balances (store) + count overdue > 30 days |
| Payables | Σ supplier balances (store) + amount due in the next 7 days + overdue |
| Stock value* | Σ `stock_value` |
| Low / out / negative stock | counts → link to the filtered stock list |
| Sales trend | daily sales of the last 30 days (line) + gross profit* |
| Top 10 items (this month) | by sales value and by qty |
| Alerts | day not closed yesterday, pending cheques, customers over their credit limit, bills overdue, held sales older than 2 days |

### 3.2 Org overview (`/app/[org]/overview`, owner/admin)
Store comparison table (sales, GP*, stock value*, receivables, payables), consolidated trend, top items across stores.

### 3.3 Platform dashboard (`/platform`)
Orgs by status, stores, active users (7/30 d), documents per day, storage used per org, orgs nearing limits.

## 4. Reports (`/app/[org]/[store]/reports/...`)
| Report | Key columns / notes | Needs |
|---|---|---|
| Sales register | date, number, customer, taxable, tax, total, paid, balance, cashier | `report.view` |
| Sales by item / brand / category / group | qty, sales, GP*, margin%*, share of total | `report.view` |
| Sales by payment mode / cashier / hour of day | | `report.view` |
| Purchase register | date, supplier, bill no., taxable, tax, total, paid, balance | `report.view` |
| Purchases by supplier / item / brand | qty, value, avg rate | `report.view` |
| **Purchase rate trend** | item × supplier × date → rate, MRP (from price history) | `cost.view` |
| Stock summary / valuation* | on hand, avg cost, value by brand/category, as of today | `cost.view` |
| Stock movement (item card) | opening, in, out, closing for a date range | `stock.read` |
| Low stock and **reorder suggestions** | on hand, reorder level, avg daily sales (30 d), suggested qty = max(reorder_qty, avg_daily × (lead_time + 7) − on_hand), grouped by preferred supplier (last supplier) | `stock.read` |
| Dead / slow stock | qty > 0, days since the last sale, value* | `stock.read` |
| Shrinkage | adjustments by reason, value* | `cost.view` |
| Supplier statement and **payables aging** | 0–30 / 31–60 / 61–90 / 90+ | `report.view` |
| Customer statement and **receivables aging** | same buckets | `report.view` |
| Gross profit (P&L-lite)* | sales taxable − COGS − sales returns + supplier credit notes (other income) − expenses = operating profit (indicative, not accounting) | `cost.view` |
| Expenses | by category and mode | `report.view` |
| Day closings | expected vs counted, variance history | `report.view` |
| **GST summary (filing helper)** | Outward: B2B invoice list (GSTIN-wise), B2C summary by rate, HSN summary (qty, taxable, tax), credit notes. Inward: ITC by rate (purchase bills − returns). Matches the GSTR-1 / GSTR-3B structure, export only | `report.view` + `reports.advanced` |
| Audit log | filter by user, entity, action | `audit.view` |

`*` = hidden without `cost.view`.

## 5. Code map
| Concern | File |
|---|---|
| KPI queries | `src/modules/analytics/queries/kpis.ts` |
| Report queries | `src/modules/analytics/queries/<report>.ts` (one file per report) |
| Report registry (title, route, permission, filters, columns) | `src/modules/analytics/report-registry.ts` |
| Dashboard UI | `src/modules/analytics/components/dashboard/*` (shared `KpiCard`, `ChartCard`) |
| Routes | `src/app/(tenant)/app/[orgSlug]/[storeCode]/(dashboard)/page.tsx`, `…/reports/[report]/page.tsx`, `src/app/(tenant)/app/[orgSlug]/overview/page.tsx` |
