# P02: Catalog

- **Goal:** a clean item master with structured attributes, aliases, store pricing, price history and fast fuzzy search.
- **Depends on:** P01 · **Parallel:** lane B may run P09-T01..T03
- **Read first:** [modules/catalog.md](../../spec/modules/catalog.md), [01-legacy-ledger-analysis.md](../../spec/01-legacy-ledger-analysis.md) §2 rows 1–3, 16–18
- **Owned paths:** `src/modules/catalog`, `src/app/(tenant)/app/[orgSlug]/[storeCode]/{items,catalog}`, `src/components/shared/{item-combobox.tsx,form/}`

## Tasks

### P02-T01 Masters
Schemas `rsl_units`, `rsl_brands`, `rsl_categories`, `rsl_item_groups` + system unit seed (`db/seeds/system.ts`). Services,
actions and list/dialog screens under `catalog/*`. Case-insensitive uniqueness. Deactivate instead of delete.

### P02-T02 Items and store items
Schemas `rsl_items`, `rsl_item_unit_conversions`, `rsl_store_items`. `buildItemDisplayName()` (unit tested). SKU auto-generation
(per org, race-safe). Item list (filters, columns) and item form with tabs Details · Pricing (this store) · Units. Block base unit
change when `base_unit_locked` is set (`lockBaseUnits()`; P03 calls it). `supplier_id` columns are plain `uuid` until
P04 ([04 §4](../../spec/04-database.md#4-standard-columns)).

### P02-T03 Aliases and search
Schema `rsl_item_aliases` + GIN trigram indexes. `normalizeAlias()` (unit tested with real-world spellings from the legacy
analysis: "1-Liter", "1Lit", "1 Ltr", "(500- ml)", "1-KG PP"…). `searchItems()` ranking per spec. `resolveItemByAlias()`.
Shared form inputs (`MoneyInput`, `QtyInput`, `RateInput`, `PercentInput`, `DateInput`) and `ItemCombobox` (keyboard-first,
takes the search action as a prop, shows price, and shows stock once P03 supplies it). Aliases tab on the item form.

### P02-T04 Prices
Schema `rsl_item_price_history` (+ append-only trigger). `recordPriceChange()`. Pricing tab edits go through it. Price history tab.
`items/bulk-pricing` grid. `getStoreItemPricing()`.

## Acceptance criteria
- [ ] Create ~30 items modelled on the legacy file (e.g., one group with 4 pack sizes, shades) in the UI. Search finds
      "fevicol heatx 1l" from "Fevocol HeatX NF 1Lit"-style input in < 300 ms locally.
- [ ] Price changes show in history with user and time. Posted history rows cannot be updated (trigger test).
- [ ] Cashier can read but not edit items. Tenant isolation tests for all catalog queries.

## Docs to update
modules/catalog (code map), 04-database, 07 registry, STATUS, change records, CHANGELOG.

## Handoff notes
_(fill at end)_
