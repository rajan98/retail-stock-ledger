# P08: Dashboards, reports and exports

- **Goal:** store, org and platform dashboards and the report catalogue with exports.
- **Depends on:** P05, P06, P07 · **Parallel:** no
- **Read first:** [modules/analytics-and-reports.md](../../spec/modules/analytics-and-reports.md), [06-ui-ux.md §4](../../spec/06-ui-ux.md)
- **Owned paths:** `src/modules/analytics`, `src/components/shared/{charts,export-button.tsx}`, report and dashboard routes, `src/app/(platform)/platform/page.tsx`

## Tasks

### P08-T01 Report infrastructure
`report-registry.ts` (title, route, permission, entitlement, filters, columns, query), generic report page
(`reports/[report]`), filter bar, `ExportButton` (CSV/XLSX client-side, formula-injection safe), `KpiCard`, `ChartCard`,
`TrendChart`, `BarList`. Reports index page grouped by area.

### P08-T02 Dashboards
Store dashboard (all widgets in spec §3.1, cost widgets gated), org overview (`/app/[org]/overview`), alerts list.

### P08-T03 Sales, purchase and stock reports
Sales register, sales by item/brand/category/group, by payment mode/cashier/hour, purchase register, purchases by
supplier/item/brand, purchase rate trend, stock summary/valuation, stock movement, low stock + reorder suggestions,
dead/slow stock, shrinkage.

### P08-T04 Party, profit, GST, audit, platform
Supplier/customer statements and aging reports, gross profit (P&L-lite), expenses, day closings, GST summary (outward
B2B/B2C/HSN/credit notes, inward ITC), audit log viewer, platform dashboard. Add indexes found necessary (`EXPLAIN ANALYZE` notes in the change record).

## Acceptance criteria
- [ ] Every report respects store scope, `cost.view`, and its entitlement. Tenant isolation tests for report queries.
- [ ] Numbers reconcile: Σ sales register = dashboard sales. Stock valuation = Σ balances. Aging totals = party balances.
- [ ] Dashboard loads < 2 s on the demo seed (1 year).

## Docs to update
modules/analytics-and-reports (report list and code map), 04-database (indexes), 07 registry, STATUS, change records, CHANGELOG.

## Handoff notes
_(fill at end)_
