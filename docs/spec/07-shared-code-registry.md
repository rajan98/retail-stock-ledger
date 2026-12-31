# 07: Shared code registry (single source of truth for reusable code)

> **Rule:** before writing a function or component, search this file. If something similar exists, **use or extend it**.
> If you create something reusable, **add it here in the same change**. If you find duplicated logic, extract it here
> and record that in the change record.
> Status: `planned` (not built yet, build it exactly here when its phase arrives) · `done` · `deprecated → use X`.

## 1. Core (server)

| Name | Path | Purpose | Used by | Phase | Status |
|---|---|---|---|---|---|
| `findLiveGrant`, `resolveEntryView` | `src/core/auth/ledger-access.ts` | Live restricted-view grant of the exact scope; sets `ctx.entryView`; a store request revokes the session's grant for another scope | context, ledger services | 01 | done |
| `containsPattern(search)` | `src/core/db/like.ts` | **The only** `ILIKE` escaping: finds user text literally anywhere | tenancy and platform-admin queries, search | 01 | done |
| `requireLedgerAccess(tx, ctx, visibility)` | `src/core/auth/ledger-access.ts` | Recheck the owner's grant inside the transaction that posts or cancels an internal document | document services | 03 | done |
| `lockStoreDocument()`, `assertDocumentVersion()`, `updateStoreDocument()` | `src/core/documents/store-document.ts` | Row lock, optimistic lock and versioned update of store documents | adjustments, counts, purchasing, sales | 03 | done |
| `scopeEntryVisibility(table, ctx)` | `src/core/db/scope.ts` | Restrict rows to `ctx.entryView`. **Mandatory** on tables with `entry_visibility` | entry queries, audit | 01 | done |
| `resolveStoreProfile()`, `storeProfileOverridesSchema`, `CATALOG_COLUMNS`, `DASHBOARD_CARDS` | `src/core/settings/store-profile.ts` | Merge presets and store overrides (`{ columns, fieldLabels, dashboardCards }`) | settings, catalog, dashboard | 01 | done |
| `env`, `getEnv()`, `parseEnv()` | `src/core/env/env.ts` | Zod-validated environment accessor, parsed on first use (works on Vercel + Node) | everything | 00 | done |
| `newId()`, `isId()` | `src/core/ids/index.ts` | UUID v7; uuid check for ids from URLs | all inserts and queries | 00, 04 | done |
| `getDb()`, types `Db`, `Tx` | `src/core/db/client.ts` | Lazily created shared client per server instance | queries, services | 00 | done |
| `withTransaction(ctx, fn)` | `src/core/db/tx.ts` | Runs `fn(tx)` in a DB transaction (passes an existing tx through) | all posting services | 00 | done |
| column helpers `id() money() rate() qty() pct() factor() bizDate() ts() enumText() enumCheck() stdColumns() docColumns() versionColumn() entryVisibility() entryVisibilityCheck()`, `DOC_STATUSES`, `ENTRY_VISIBILITIES` | `src/core/db/columns.ts` | Consistent column types (not server-only, so drizzle-kit can load it) | every `schema.ts` | 00, 01 | done |
| `rsl` (pgSchema) | `src/core/db/rsl-schema.ts` (barrel: `src/core/db/schema.ts`) | `pgSchema('rsl')`; barrel exports all schemas | drizzle config, modules | 00 | done |
| `scopeOrg(table, ctx)` / `scopeStore(table, ctx)` | `src/core/db/scope.ts` | Tenant WHERE fragments. **Mandatory for tenant queries** | all queries | 01 | done |
| `runMigrations(url)` | `scripts/lib/migrate.ts` | Apply migrations without `CREATE SCHEMA` | `db:migrate`, test setup | 00 | done |
| `upsertSuperAdmin()` | `scripts/lib/super-admin.ts` | Create or recover a super admin, audited | CLI | 01 | done |
| `startEmbeddedDb()` | `tests/integration/embedded-db.ts` | Throwaway Postgres 17, bootstrapped | integration tests, E2E | 01 | done |
| `readExternalTestDb()`, `getTestDbConfig()`, `connectTestDb()`, `truncateRsl()` | `tests/integration/test-db.ts` | Guarded test database access | integration tests | 00, 01 | done |
| `setupOrg()`, `createSuperAdmin()`, `userContext()`, `contextFor()`, `storeInput()`, `memberInput()` | `src/modules/tenancy/__tests__/fixtures.ts` | Real orgs, stores and users for tests | integration tests | 01 | done |
| `AppError`, `ErrorCode`, `toActionResult()`, `ActionResult<T>` | `src/core/errors/` | Error model. Rethrow Next `redirect()`/`notFound()` errors before `toActionResult` | everywhere | 00 | done |
| `logger` | `src/core/logger/logger.ts` | Structured JSON logging; redacts query parameters in errors | everywhere | 00 | done |
| `D()`, `sum()`, `roundMoney()`, `roundRate()`, `isZero()` | `src/core/money/decimal.ts` | Decimal math (decimal.js, HALF_UP). `D()` rejects fractional JS numbers: pass strings | tax, inventory, totals, reports | 00 | done |
| `decimalString()`, `optionalDecimalString()`, `MONEY_INPUT`, `RATE_INPUT`, `QTY_INPUT`, `PCT_INPUT`, `FACTOR_INPUT` | `src/core/money/input.ts` | Zod rules for decimal inputs (client-safe) | validators | 02 | done |
| `onUniqueViolation(message)` | `src/core/db/unique.ts` | Turn a unique-constraint error into `CONFLICT` | tenancy, catalog | 02 | done |
| `lockOrganization(tx, orgId)` | `src/core/tenancy/lock.ts` | Serialize per-organization checks (limits, SKU numbers) | tenancy, catalog | 02 | done |
| `runSystemSeed(url)` | `scripts/lib/seed.ts` | Seed system data (units) | `db:seed`, tests, E2E | 02 | done |
| `formatMoney()`, `formatQty()`, `formatRate()`, `formatPct()`, `amountInWords()` | `src/core/money/format.ts` | en-IN formatting | UI, print | 00 | done |
| `toBusinessDate(instant, tz)`, `todayInStore(ctx)`, `fiscalYearOf(date)`, `fiscalYearRange(date)`, `formatDate()`, `formatDateTime()` | `src/core/dates/dates.ts` | Date logic; business dates are `yyyy-MM-dd` strings | numbering, documents, reports | 00, 04 | done |
| `AuthProvider`, `getAuth()` | `src/core/auth/provider.ts` | Auth adapter | context, auth routes, account services | 01 | done |
| `signIn()`, `consumePasswordAttempt()`, `PASSWORD_ATTEMPT_LIMIT` | `src/core/auth/sign-in.ts` | Anonymous sign-in; 5 attempts per 15 min counter | auth actions, PIN | 01 | done |
| `signInAction`, `signOutAction`, `changePasswordAction` | `src/core/auth/actions.ts` | Account server actions | login, user menu | 01 | done |
| `consumeRateLimit(db, key, limit)`, `resetRateLimit()` | `src/core/auth/rate-limit.ts` | Atomic fixed-window limiter (`rsl_auth_rate_limits`) | sign-in, password, PIN | 01 | done |
| `passwordSchema`, `emailSchema`, `MIN_PASSWORD_LENGTH` | `src/core/auth/password.ts` | Password policy and lowercase email (client-safe) | forms, services, CLI | 01 | done |
| `hashPin()`, `verifyPinHash()` | `src/core/auth/better-auth/pin-hash.ts` | Salted scrypt for owner PINs | ledger access | 01 | done |
| `PERMISSIONS`, `ROLE_PERMISSIONS`, `hasPermission()`, type `Permission` | `src/core/auth/permissions.ts` | RBAC (client-safe) | actions, UI gates | 01 | done |
| `requirePermission()` | `src/core/auth/require-permission.ts` | Throw `FORBIDDEN` | `defineAction`, services | 01 | done |
| `getRequestContext()`, `getUserContext()`, `requireUserPage()`, `requireSuperAdminPage()` | `src/core/context/server.ts` | Context for pages (cached; 404/redirect) | pages, layouts | 01 | done |
| `resolveTenant()`, `buildRequestContext()`, `listAccessibleStores()`, type `AccessibleOrg` | `src/core/context/tenant.ts` | Membership and store access | context, switcher, `/app` | 01 | done |
| `getRequestInfo(headers)` | `src/core/context/request-info.ts` | requestId, IP, user agent | context, sign-in, audit | 01 | done |
| `defineAction()`, `authorizeUser()`, `authorizeTenant()`, `TenantRef` | `src/core/actions/define-action.ts` | **The only way** to write server actions (auth, tenant, permission, entitlement, Zod, errors) | all `actions.ts` | 01 | done |
| `defineRoute()` | `src/core/actions/define-route.ts` | Same for route handlers, plus same-origin check | `route.ts` | 01 | done |
| `ENTITLEMENTS`, `getEntitlements()`, `setEntitlement()`, `requireEntitlement()`, `hasFeature()`, `getLimit()` | `src/core/entitlements/` | Per-org feature and limit checks | tenancy, media, sales, import | 01 | done |
| `SETTINGS`, `getSetting()`, `setSetting()` | `src/core/settings/` | Org/store settings | all modules | 01 | done |
| `recordAudit(db, actor, event)` | `src/core/audit/record.ts` | Write an audit row; redacts secret keys | all services | 01 | done |
| `ORG_ROLES`, `ORG_STATUSES`, `GST_REGISTRATION_TYPES`, `STORE_CODE_PATTERN`, `ORG_SLUG_PATTERN`, `ORG_PAGE_SEGMENTS` | `src/core/tenancy/types.ts` | Tenancy enumerations (client-safe) | schema, validators, UI | 01 | done |
| `ENTRY_VIEWS`, `UNLOCKED_VIEWS`, `LEDGER_UNLOCK_PURPOSES` | `src/core/auth/types.ts` | Restricted-view enumerations | ledger access, UI | 01 | done |
| `stripCostFields(ctx, rows, fields)` | `src/core/auth/cost-visibility.ts` | Null cost and profit fields without `cost.view` | queries returning cost | 03 | done |
| `nextDocumentNumber(tx, ctx, docType, date)`, `formatDocumentNumber()` (`format.ts`, client-safe) | `src/core/numbering/` | Gap-free per store/doc/FY number | every posting | 03 | done |
| `assertDateOpen(tx, ctx, date)` | `src/core/period-lock/` | Block posting or cancelling on closed days (locks the day row, creating an open one if missing) | every post/cancel | 03 | done |
| `assertDocDateAllowed(ctx, date)` | `src/core/period-lock/` | Future and backdate validation | every document | 03 | done |
| `computeLine()`, `computeDocumentTotals()`, `resolveTaxMode()`, `splitGst()`, `inclusiveToTaxable()`, `taxableToInclusive()` | `src/core/tax/gst.ts` | **The only GST/total calculator** (server + client) | purchase, sale, returns, POS UI | 03 | done |
| `allocateBillLevelAmounts()` | `src/core/tax/allocation.ts` | Spread bill discount and charges across lines (landed cost) | tax engine, purchasing | 03 | done |
| `assertTransition(from, to, label)`, `entryClassFor(ctx)`, `DOC_TYPES`, `DOC_PREFIXES`, `DOC_TYPE_LABELS` | `src/core/documents/` | Document status guard, visibility class of new documents, document kinds | all document services | 03 | done |
| `StorageAdapter`, `getStorage()` | `src/core/storage/` | Object storage | media | 09 | planned |

## 2. Module public APIs (import only via `src/modules/<m>/index.ts`)

| Name | Module | Purpose | Used by | Phase | Status |
|---|---|---|---|---|---|
| `createOrganization`, `updateOrganization`, `setOrganizationStatus`, `updateEntitlements` | tenancy | Organization lifecycle | platform-admin, settings | 01 | done |
| `createStore`, `updateStore`, `setStoreActive` | tenancy | Stores within `stores.max` | settings, platform-admin | 01 | done |
| `createMember`, `updateMember`, `setMemberStatus`, `setMemberPassword` | tenancy | Accounts and memberships within `users.max`; only the super admin adds an existing account, with a new password | settings, platform-admin | 01 | done |
| `assertAccountNotOnlyOwner(tx, userId)` | tenancy (`service/owners.ts`) | **The only** "organization keeps an active owner" rule (member services use `assertAnotherOwner`) | platform-admin | 01 | done |
| `GST_STATES`, `GST_TYPE_LABELS` (`types`), `stateWithoutGstin()` (`validators`) | tenancy | GST texts and the state kept when a store becomes unregistered (client-safe) | store and organization forms | 01 | done |
| `updateSettings` | tenancy | Audited organization/store settings write | settings | 01 | done |
| `getOrganization`, `listStores`, `getStore`, `listMembers`, `getSettingsForm`, `listOrganizations` | tenancy | Read models (take a `TenancyActor`) | routes, platform-admin | 01 | done |
| `platformActor(user, orgId)`, `assertSuperAdmin`, types `TenancyActor`, `PlatformActor` | tenancy | Reuse tenancy services from the platform console | platform-admin | 01 | done |
| `clearOwnerPin` | tenancy | Super admin clears a forgotten PIN | platform-admin | 01 | done |
| `*Action` (`createStoreAction`, `createMemberAction`, `updateSettingsAction`…) and `ledger-actions` (`unlockLedgerAction`, `lockLedgerAction`…) | tenancy `actions.ts`, `ledger-actions.ts` | Org self-service and restricted-view actions | settings pages, top bar | 01 | done |
| Components `MembersManager`, `OrganizationForm`, `StoreForm`, `StoresTable`, `SettingsForm`, `SettingsScopeSelect`, `StoreProfileForm` | tenancy | Screens shared by org settings and platform console | routes | 01 | done |
| `setUserStatus`, `setUserPassword`, `setSuperAdmin`, `listPlatformUsers`, `listAuditLogs`, `listAuditActions`, `getOrgStatusCounts`, `listOrgOptions`, `listOwnerPinUserIds` | platform-admin | Platform-wide accounts and audit | platform routes | 01 | done |
| `buildItemDisplayName(item)`, `itemSearchText(item, noiseWords)` | catalog (`naming.ts`, client-safe) | Canonical item name and normalized search text | catalog, import, print | 02 | done |
| `normalizeAlias(text, noiseWords)`, `searchTerms(normalized)` | catalog (`naming.ts`) | Normalization for alias matching and search (lowercase, unify units "ltr/liter/lit → l", strip punctuation) | catalog, purchasing, import | 02 | done |
| `searchItems(ctx, q, opts)`, `findItemIds(ctx, q, limit)` | catalog | Fuzzy item search (name/SKU/alias, optional supplier preference); ids for lists, results with price for pickers | ItemCombobox, item list, POS, purchase | 02 | done |
| `resolveItemByAlias(ctx, text, {supplierId})`, `addAlias(ctx, input)` | catalog | Best match + candidates; learn a supplier name (accepts a `Tx`) | purchasing, import | 02 | done |
| `recordPriceChange(tx, ctx, change)` | catalog | **The only** price writer: append history and update the current value | catalog, purchasing | 02 | done |
| `getStoreItemPricing(ctx, itemId)` | catalog | Selling price, MRP, GST and tax-inclusive flag of one item (add a batch form in P06) | sales | 02 | done |
| `recordStockMovements(tx, ctx, movements, options)` | inventory | **The only writer** of stock movements and balances (locks, WAC, negative policy) | purchasing, sales, inventory | 03 | done |
| `reverseStockForDocument(tx, ctx, docType, docId)` | inventory | Mirror movements on cancel | all cancels | 03 | done |
| `getStockOnHand(ctx, itemIds)` | inventory | Current qty and avg (blended: hide avg for `findItemsWithHiddenMovements` in partial views) | POS, purchase, reports | 03 | done |
| `listItemMovements`, `listDocumentMovements`, `findItemsWithHiddenMovements` | inventory | Movements within the entry view | stock card, document ledger tabs | 03 | done |
| `searchItemsWithStock(ctx, q, opts)`, `searchItemsWithStockAction` | inventory | `searchItems` + stock on hand (current store only) | ItemCombobox | 03 | done |
| `updatePreferences(ctx, input)` | catalog (`service/preferences.ts`) | `updateSettings` plus catalog reindex when alias noise words change | preferences page | 02 | done |
| `lockBaseUnits(tx, ctx, itemIds)` | catalog | Mark items whose base unit can no longer change | inventory ledger | 02 | done |
| `reconcileBalances(ctx, storeId, { apply })` | inventory | Rebuild balances from movements (`pnpm rsl:reconcile-stock`) | script, admin | 03 | done |
| `postPartyLedger(tx, ctx, entries, options)` | parties | **The only writer** of party ledger entries | purchasing, sales, parties | 04 | done |
| `reversePartyLedgerForDocument(tx, ctx, docType, docId)` | parties | Mirror entries on cancel | all cancels | 04 | done |
| `allocateSettlement(tx, ctx, input)`, `listOpenTargets`, `lockSettlementSource`, `hasActiveSettlements`, `paymentStatusFor`, `SETTLEMENT_TARGETS` | parties | Create settlements + update the target's paid/balance/status; open targets FIFO | supplier payments, credit notes, returns, receipts, sale payments | 04 | done |
| `voidSettlementsForSource(tx, ctx, sourceType, sourceId)` | parties | Undo allocations on cancel | all cancels | 04 | done |
| `getPartyBalance(ctx, partyType, partyId)`, `getPartyBalances`, `getPartyStatement`, `getAging(ctx, partyType, { asOf })`, `getPartyFigures` | parties | Current-store balances, statements and aging buckets | party pages, dashboards, reports | 04 | done |
| `getWalkInCustomer(ctx)` | parties | The org's system walk-in customer | sales | 04 | done |
| `postPurchaseBill`, `cancelPurchaseBill` … | purchasing | Purchase lifecycle | actions, import | 05 | planned |
| `postSale`, `cancelSale`, `createShareLink` … | sales | Sale lifecycle | actions | 06 | planned |
| `getDayCashSummary(ctx, date)` | cash | Expected cash computation | day closing, dashboard | 07 | planned |
| `kpi.*`, `report.*` query builders | analytics | Dashboards and reports | analytics pages, export | 08 | planned |
| `createUpload`, `confirmUpload`, `getMediaUrl`, `deleteMedia` | media | Media lifecycle (entitlement + quota checks) | catalog, purchasing, cash, tenancy | 09 | planned |
| `parseSpreadsheet` (client), `validateImportBatch`, `commitImportBatch` | data-import | Import pipeline | import wizard | 10 | planned |

## 3. Shared UI components

| Component | Path | Purpose | Phase | Status |
|---|---|---|---|---|
| `LedgerViewSwitcher` | `src/components/layout/ledger-view-switcher.tsx` | Owner PIN prompt, view selector and lock | 01 | done |
| `AppShell`, `TopBar`, `SideNav`, `MobileNav`/`MobileMenuButton`, `NavLinks`, `StoreSwitcher`, `UserMenu`, `OrgStatusBanner`, `RememberStore` | `src/components/layout/` (`app-shell.tsx`, `nav-links.tsx`…) | App frame | 01 | done |
| `NAV_ITEMS`, `visibleNavItems()`, `isNavItemActive()` | `src/components/layout/nav-config.ts` | The only list of nav entries | 01 | done |
| `storePath()`, `storeCodeFromPath()`, `switchStorePath()`, `parseLastStore()`, `landingPath()`, `LAST_STORE_COOKIE` | `src/components/layout/store-path.ts` | Tenant URL helpers (client-safe) | 01 | done |
| `PageHeader` | `src/components/shared/page-header.tsx` | Title, breadcrumbs and actions | 01 | done |
| `SectionTabs` | `src/components/shared/section-tabs.tsx` | Tabs above a group of pages | 01 | done |
| `DataTable`, `createDataTableColumnHelper` | `src/components/shared/data-table/` (import from `index.ts`) | TanStack v9 table: server pagination, sort, search, filters (nuqs), column visibility, row actions, mobile cards | 01 | done |
| `parseTableParams()`, `parseSort()`, `serializeSort()`, `nextSort()` | `src/components/shared/data-table/search-params.ts` | Server pages read the table's URL state | 01 | done |
| `FormField`, `TextField`, `TextAreaField`, `FormError` | `src/components/shared/form/form-fields.tsx` | Labelled fields and form-level error | 01 | done |
| `PermissionGate`, `FeatureGate` | `src/components/shared/gates.tsx` | Conditional UI (inside the tenant shell only) | 01 | done |
| `ConfirmDialog` | `src/components/shared/confirm-dialog.tsx` | Confirmations (post, cancel, reopen) | 01 | done |
| `ActionConfirmDialog` | `src/components/shared/action-confirm-dialog.tsx` | `ConfirmDialog` that runs a server action: success toast, error inside the dialog. Mount only while open | 01 | done |
| `EmptyState`, `StatusBadge`, `MoneyText`, `QtyText`, `DateText` | `src/components/shared/{empty-state,status-badge,money-text,qty-text,date-text}.tsx` | Display primitives | 01 | done |
| `LoginForm`, `ChangePasswordForm` | `src/core/auth/components/` | Account forms | 01 | done |
| `MoneyInput`, `QtyInput`, `RateInput`, `PercentInput`, `DateInput` | `src/components/shared/form/decimal-inputs.tsx` | Decimal-safe inputs (string values) | 02 | done |
| `ItemCombobox` | `src/components/shared/item-combobox.tsx` | Fuzzy item search with price (stock from P03), keyboard-first; search function passed as a prop | 02 | done |
| `OptionSelect` | `src/components/shared/form/option-select.tsx` | Full-width select over `{ value, label }` with an optional "none" entry | 02 | done |
| `CancelReasonDialog` | `src/components/shared/document/cancel-reason-dialog.tsx` | "Why are you cancelling?" confirmation used by document and balance cancels | 04 | done |
| `SupplierCombobox`, `CustomerCombobox` (with quick-add) | `src/components/shared/party-combobox.tsx` | Party pickers | 04 | done |
| `SearchCombobox` | `src/components/shared/search-combobox.tsx` | Debounced, keyboard-first search popover behind the item and party pickers | 04 | done |
| `CheckboxField` | `src/components/shared/form/checkbox-field.tsx` | Labelled checkbox form field | 04 | done |
| `GSTIN_PATTERN`, `requiredText()`, `optionalText()`, `optionalMatching()`, `optionalGstin`, `optionalPhone`, `optionalEmail`, `optionalId`, `businessDate`, `isZeroText()` | `src/core/validation/fields.ts` | Shared input field rules | 04 | done |
| `DocumentLinesEditor`, `lineColumns` | `src/components/shared/document/lines-editor.tsx` | **One** line grid for all documents, configured by a column set | 03 | done |
| `DocumentTotalsPanel` | `src/components/shared/document/totals-panel.tsx` | Totals + GST breakup + round-off (uses `computeDocumentTotals`) | 03 | done |
| `DocumentActionsBar`, `DocumentStatusHeader`, `LedgerEffectsTab`, `AuditTab` (data: `core/audit/queries.ts#listEntityAudit`) | `src/components/shared/document/` | Document view chrome | 03 | done |
| `PaymentSplitInput` | `src/components/shared/payment-split-input.tsx` | Multi-mode payments (sales, receipts, supplier payments) | 04 | done |
| `AllocationGrid` | `src/components/shared/allocation-grid.tsx` | Allocate an amount to open bills or sales (FIFO autofill) | 04 | done |
| `paymentSummary()`, `allocationSummary()`, `positiveAllocations()`, `autoAllocate()`, `newPaymentRow()` | `src/components/shared/money-split.ts` | Client-safe math behind the two inputs; forms check `valid` before submit | 04 | done |
| `DateRangePicker` (presets: today, yesterday, this week, month, FY) | `src/components/shared/date-range-picker.tsx` | Filters | 03 | done |
| `ExportButton` | `src/components/shared/export-button.tsx` | CSV/XLSX export of the current table query | 08 | planned |
| `KpiCard`, `ChartCard`, `TrendChart`, `BarList` | `src/components/shared/charts/` | Dashboards | 08 | planned |
| `PrintLayout` (A4/thermal), `InvoiceTemplate` | `src/components/shared/print/` | Printing | 06 | planned |
| `MediaUploader`, `MediaImage` | `src/components/shared/media/` | Uploads and display | 09 | planned |

## 4. Shared client hooks

| Hook | Path | Purpose | Phase | Status |
|---|---|---|---|---|
| `useActionForm({ schema, action, defaultValues… })` | `src/hooks/use-action-form.ts` | RHF + Zod + server action + field errors + toasts | 01 | done |
| `useHotkeys` | `src/hooks/use-hotkeys.ts` | Keyboard shortcuts (POS) | 06 | planned |
| `useAutosaveDraft` | `src/hooks/use-autosave-draft.ts` | Draft autosave to the server (never browser storage) | 03 | done |
| `useStoreContext()`, `StoreContextProvider` | `src/hooks/use-store-context.ts` | Current org, store, permissions, entitlements on the client (tenant shell only) | 01 | done |
