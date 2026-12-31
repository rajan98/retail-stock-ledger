# 07: Shared code registry (single source of truth for reusable code)

> **Rule:** before writing a function or component, search this file. If something similar exists, **use or extend it**.
> If you create something reusable, **add it here in the same change**. If you find duplicated logic, extract it here
> and record that in the change record.
> Status: `planned` (not built yet, build it exactly here when its phase arrives) · `done` · `deprecated → use X`.

## 1. Core (server)

| Name | Path | Purpose | Used by | Phase | Status |
|---|---|---|---|---|---|
| `requireLedgerAccess`, `scopeEntryVisibility` | `src/core/auth/ledger-access.ts`, `src/core/db/scope.ts` | Validate grant and constrain entries | actions, queries, exports | 01 | planned |
| `resolveStoreProfile` | `src/core/settings/store-profile.ts` | Merge presentation defaults and store overrides | catalog, dashboard | 01 | planned |
| `env`, `getEnv()`, `parseEnv()` | `src/core/env/env.ts` | Zod-validated environment accessor, parsed on first use (works on Workers + Node) | everything | 00 | done |
| `newId()` | `src/core/ids/index.ts` | UUID v7 | all inserts | 00 | done |
| `getDb()`, types `Db`, `Tx` | `src/core/db/client.ts` | Per-request Drizzle instance for `DB_CONNECTION_MODE`. Call once per action/route and pass it on | queries, services | 00 | done |
| `withTransaction(ctx, fn)` | `src/core/db/tx.ts` | Runs `fn(tx)` in a DB transaction (passes an existing tx through) | all posting services | 00 | done |
| column helpers `id() money() rate() qty() pct() factor() bizDate() ts() enumText() enumCheck() stdColumns() docColumns() versionColumn()`, `DOC_STATUSES` | `src/core/db/columns.ts` | Consistent column types (not server-only, so drizzle-kit can load it) | every `schema.ts` | 00 | done |
| `rsl` (pgSchema) | `src/core/db/rsl-schema.ts` (barrel: `src/core/db/schema.ts`) | `pgSchema('rsl')`; barrel exports all module schemas | drizzle config, modules | 00 | done |
| `scopeOrg(table, ctx)` / `scopeStore(table, ctx)` | `src/core/db/scope.ts` | Tenant WHERE fragments. **Mandatory for tenant queries** | all queries | 01 | planned |
| `runMigrations(url)` | `scripts/lib/migrate.ts` | Apply migrations without `CREATE SCHEMA` | `db:migrate`, test setup | 00 | done |
| `getTestDbConfig()`, `connectTestDb()`, `truncateRsl()` | `tests/integration/test-db.ts` | Guarded test database access | integration tests | 00 | done |
| `AppError`, `ErrorCode`, `toActionResult()`, `ActionResult<T>` | `src/core/errors/` | Error model. Rethrow Next `redirect()`/`notFound()` errors before `toActionResult` | everywhere | 00 | done |
| `logger` | `src/core/logger/logger.ts` | Structured JSON logging; redacts query parameters in errors | everywhere | 00 | done |
| `D()`, `sum()`, `roundMoney()`, `roundRate()`, `isZero()` | `src/core/money/decimal.ts` | Decimal math (decimal.js, HALF_UP). `D()` rejects fractional JS numbers: pass strings | tax, inventory, totals, reports | 00 | done |
| `formatMoney()`, `formatQty()`, `formatRate()`, `formatPct()`, `amountInWords()` | `src/core/money/format.ts` | en-IN formatting | UI, print | 00 | done |
| `toBusinessDate(instant, tz)`, `todayInStore(ctx)`, `fiscalYearOf(date)`, `formatDate()`, `formatDateTime()` | `src/core/dates/dates.ts` | Date logic; business dates are `yyyy-MM-dd` strings | numbering, documents, reports | 00 | done |
| `getRuntime()`, `getPlatformBindings()`, `waitUntil()` | `src/core/runtime/` | Cloudflare/Node abstraction | db client | 00 | done |
| `AuthProvider`, `getAuth()` | `src/core/auth/provider.ts` | Auth adapter | context, auth routes | 01 | planned |
| `PERMISSIONS`, `ROLE_PERMISSIONS`, `requirePermission()`, `hasPermission()` | `src/core/auth/permissions.ts` | RBAC | actions, UI gates | 01 | planned |
| `getRequestContext()`, `resolveTenant()` | `src/core/context/` | Build `RequestContext` | actions, pages | 01 | planned |
| `defineAction()`, `defineRoute()` | `src/core/actions/` | **The only way** to write server actions and route handlers (auth, tenant, permission, entitlement, Zod, errors) | all `actions.ts`, `route.ts` | 01 | planned |
| `ENTITLEMENTS`, `requireEntitlement()`, `getLimit()` | `src/core/entitlements/` | Per-org feature and limit checks | tenancy, media, sales, import | 01 | planned |
| `SETTINGS`, `getSetting()`, `setSetting()` | `src/core/settings/` | Org/store settings | all modules | 01 | planned |
| `recordAudit(tx, ctx, event)` | `src/core/audit/` | Write an audit log row | all services | 01 | planned |
| `stripCostFields(ctx, rows)` | `src/core/auth/cost-visibility.ts` | Remove cost and profit fields without `cost.view` | queries returning cost | 03 | planned |
| `nextDocumentNumber(tx, ctx, docType, date)` | `src/core/numbering/` | Gap-free per store/doc/FY number | every posting | 03 | planned |
| `assertDateOpen(tx, storeId, date)` | `src/core/period-lock/` | Block posting or cancelling on closed days | every post/cancel | 03 | planned |
| `assertDocDateAllowed(ctx, date)` | `src/core/period-lock/` | Future and backdate validation | every document | 03 | planned |
| `computeLine()`, `computeDocumentTotals()`, `resolveTaxMode()`, `splitGst()`, `inclusiveToTaxable()` | `src/core/tax/gst.ts` | **The only GST/total calculator** (server + client) | purchase, sale, returns, POS UI | 03 | planned |
| `allocateBillLevelAmounts()` | `src/core/tax/allocation.ts` | Spread bill discount and charges across lines (landed cost) | purchasing | 05 | planned |
| `assertTransition(doc, from, to)` | `src/core/documents/lifecycle.ts` | Document status guard | all document services | 03 | planned |
| `StorageAdapter`, `getStorage()` | `src/core/storage/` | Object storage | media | 09 | planned |

## 2. Module public APIs (import only via `src/modules/<m>/index.ts`)

| Name | Module | Purpose | Used by | Phase | Status |
|---|---|---|---|---|---|
| `createOrganization`, `createStore`, `createMember`, `setMemberPassword`, `listAccessibleStores` | tenancy | Tenancy lifecycle | platform-admin, layout | 01 | planned |
| `buildItemDisplayName(item)` | catalog | Canonical item name from brand, group, shade and pack | catalog, import, print | 02 | planned |
| `normalizeAlias(text)` | catalog | Normalization for alias matching (lowercase, unify units "ltr/liter/lit → l", strip punctuation) | catalog, purchasing, import | 02 | planned |
| `searchItems(ctx, q, opts)` | catalog | Fuzzy item search (name/SKU/alias, optional supplier preference) with price | ItemCombobox, POS, purchase | 02 | planned |
| `resolveItemByAlias(ctx, text, supplierId?)` | catalog | Best match + candidates | purchasing, import | 02 | planned |
| `recordPriceChange(tx, ctx, change)` | catalog | Append price history and update the current value | catalog, purchasing | 02 | planned |
| `getStoreItemPricing(ctx, itemIds)` | catalog | Selling price, MRP, GST and tax-inclusive flag | sales | 02 | planned |
| `recordStockMovements(tx, ctx, movements[])` | inventory | **The only writer** of stock movements and balances (locks, WAC, negative policy) | purchasing, sales, inventory | 03 | planned |
| `reverseStockForDocument(tx, ctx, docType, docId)` | inventory | Mirror movements on cancel | all cancels | 03 | planned |
| `getStockOnHand(ctx, itemIds)` | inventory | Current qty and avg | POS, purchase, reports | 03 | planned |
| `searchItemsWithStock(ctx, q, opts)` | inventory | `searchItems` + stock on hand (current store only) | ItemCombobox after P03 | 03 | planned |
| `lockBaseUnits(tx, ctx, itemIds)` | catalog | Mark items whose base unit can no longer change | inventory ledger | 02 | planned |
| `reconcileBalances(ctx, storeId)` | inventory | Rebuild balances from movements | script, admin | 03 | planned |
| `postPartyLedger(tx, ctx, entries[])` | parties | **The only writer** of party ledger entries | purchasing, sales, parties | 04 | planned |
| `reversePartyLedgerForDocument(tx, ctx, docType, docId)` | parties | Mirror entries on cancel | all cancels | 04 | planned |
| `allocateSettlement(tx, ctx, { source, targets | 'fifo' })` | parties | Create settlements + update the target's paid/balance/status | supplier payments, credit notes, returns, receipts, sale payments | 04 | planned |
| `voidSettlementsForSource(tx, ctx, sourceType, sourceId)` | parties | Undo allocations on cancel | all cancels | 04 | planned |
| `getPartyBalance(ctx, partyType, partyId, storeId?)`, `getAging(ctx, partyType, …)` | parties | Balances and aging buckets | party pages, dashboards, reports | 04 | planned |
| `getWalkInCustomer(ctx)` | parties | The org's system walk-in customer | sales | 04 | planned |
| `postPurchaseBill`, `cancelPurchaseBill` … | purchasing | Purchase lifecycle | actions, import | 05 | planned |
| `postSale`, `cancelSale`, `createShareLink` … | sales | Sale lifecycle | actions | 06 | planned |
| `getDayCashSummary(ctx, date)` | cash | Expected cash computation | day closing, dashboard | 07 | planned |
| `kpi.*`, `report.*` query builders | analytics | Dashboards and reports | analytics pages, export | 08 | planned |
| `createUpload`, `confirmUpload`, `getMediaUrl`, `deleteMedia` | media | Media lifecycle (entitlement + quota checks) | catalog, purchasing, cash, tenancy | 09 | planned |
| `parseSpreadsheet` (client), `validateImportBatch`, `commitImportBatch` | data-import | Import pipeline | import wizard | 10 | planned |

## 3. Shared UI components

| Component | Path | Purpose | Phase | Status |
|---|---|---|---|---|
| `LedgerViewSwitcher` | `src/components/layout/ledger-view-switcher.tsx` | Owner PIN prompt, scope and lock | 01 | planned |
| `AppShell`, `TopBar`, `SideNav`, `MobileNav`, `StoreSwitcher` | `src/components/layout/` | App frame | 01 | planned |
| `PageHeader` | `src/components/shared/page-header.tsx` | Title, breadcrumbs and actions | 01 | planned |
| `DataTable` | `src/components/shared/data-table/` | TanStack table with server pagination, sorting, filters (nuqs), column visibility, row actions and mobile card mode | 01 | planned |
| `PermissionGate`, `FeatureGate` | `src/components/shared/gates.tsx` | Conditional UI | 01 | planned |
| `ConfirmDialog` | `src/components/shared/confirm-dialog.tsx` | Confirmations (post, cancel, reopen) | 01 | planned |
| `EmptyState`, `StatusBadge`, `MoneyText`, `QtyText`, `DateText` | `src/components/shared/` | Display primitives | 01 | planned |
| `FormField` wrappers, `MoneyInput`, `QtyInput`, `RateInput`, `PercentInput`, `DateInput` | `src/components/shared/form/` | Decimal-safe inputs (string values) | 02 | planned |
| `ItemCombobox` | `src/components/shared/item-combobox.tsx` | Fuzzy item search with stock and price, keyboard-first; search function passed as a prop | 02 | planned |
| `SupplierCombobox`, `CustomerCombobox` (with quick-add) | `src/components/shared/party-combobox.tsx` | Party pickers | 04 | planned |
| `DocumentLinesEditor` | `src/components/shared/document/lines-editor.tsx` | **One** line grid for all documents, configured by a column set | 03 | planned |
| `DocumentTotalsPanel` | `src/components/shared/document/totals-panel.tsx` | Totals + GST breakup + round-off (uses `computeDocumentTotals`) | 03 | planned |
| `DocumentActionsBar`, `DocumentStatusHeader`, `LedgerEffectsTab`, `AuditTab` | `src/components/shared/document/` | Document view chrome | 03 | planned |
| `PaymentSplitInput` | `src/components/shared/payment-split-input.tsx` | Multi-mode payments (sales, receipts, supplier payments) | 04 | planned |
| `AllocationGrid` | `src/components/shared/allocation-grid.tsx` | Allocate an amount to open bills or sales (FIFO autofill) | 04 | planned |
| `DateRangePicker` (presets: today, yesterday, this week, month, FY) | `src/components/shared/date-range-picker.tsx` | Filters | 03 | planned |
| `ExportButton` | `src/components/shared/export-button.tsx` | CSV/XLSX export of the current table query | 08 | planned |
| `KpiCard`, `ChartCard`, `TrendChart`, `BarList` | `src/components/shared/charts/` | Dashboards | 08 | planned |
| `PrintLayout` (A4/thermal), `InvoiceTemplate` | `src/components/shared/print/` | Printing | 06 | planned |
| `MediaUploader`, `MediaImage` | `src/components/shared/media/` | Uploads and display | 09 | planned |

## 4. Shared client hooks

| Hook | Path | Purpose | Phase | Status |
|---|---|---|---|---|
| `useActionForm(action, schema)` | `src/hooks/use-action-form.ts` | RHF + Zod + server action + field errors + toasts | 01 | planned |
| `useHotkeys` | `src/hooks/use-hotkeys.ts` | Keyboard shortcuts (POS) | 06 | planned |
| `useAutosaveDraft` | `src/hooks/use-autosave-draft.ts` | Draft autosave | 03 | planned |
| `useStoreContext()` | `src/hooks/use-store-context.ts` | Current org and store info on the client | 01 | planned |
