# Module: Catalog

**Folder:** `src/modules/catalog` · **Phase:** 02 · **Level:** org (store-level pricing in `rsl_store_items`)

## 1. Purpose
One clean item master per organization. It replaces free-text item names, stores structured attributes, maps the messy
names on supplier bills to items through aliases, and keeps price history.

## 2. Business rules
[Store profiles](../11-restricted-access-and-store-profiles.md#4-store-profiles) adjust presentation only.
Keep internal supplier aliases and price history out of unauthorized results, including autocomplete.

1. **Item = SKU.** One shade + one pack size = one item ("UC Exterior Emulsion Signal Red 4 L"). Items with the same
   base product share an **item group** ("UC Exterior Emulsion Dark Shade").
2. Required fields: name (auto-suggested by `buildItemDisplayName`, editable), base unit, GST rate (blank takes the
   category's `default_gst_rate`, else 18), and `track_stock` (default true). SKU is auto-generated (`ITM-000001`, per
   org, race-safe) when blank. Saves use the item's `version`; a stale edit raises `CONFLICT`.
3. `buildItemDisplayName({brand, group|name, shade, packSize, packUnit})` → `"Fevicol Marine NF 2 KG"`. It is used in
   forms, import and print, so the format is consistent everywhere.
4. **Pack size vs base unit:** base unit is how stock is counted (PCS for a 4 L can, BAG for a 40 kg bag, KG for loose
   cement). `pack_size` + `pack_unit` describe the content of one base unit (4 LTR) and drive "cost per litre/kg" display.
5. **Unit conversions** (optional): extra purchase/sale units with a factor to base (BOX = 12 PCS). Lines store
   `conversion_factor` so history is stable if conversions change later.
6. **Aliases:** `normalizeAlias()` lowercases, trims, collapses spaces, unifies unit spellings (`ltr|liter|litre|lit|l → l`,
   `kgs|kg → kg`, `gms|gm|g → g`, `ml → ml`), strips punctuation, and removes the brand noise words in setting `catalog.alias_noise_words`.
   An alias can be global or tied to a supplier. Posting a purchase line with a new supplier text for an item
   **auto-creates** a supplier alias (source `purchase`). The same text on another item is a `CONFLICT`. Saving changed
   noise words on the preferences page rebuilds aliases and search text in the same transaction (`reindexCatalog`); an
   alias that would then equal another keeps its old form.
7. **Search** (`searchItems`): ranks exact SKU > exact alias (same supplier first) > partly typed SKU and trigram match
   of name, brand, shade or alias (every word counts, typos allowed) > brand name. Returns the store selling price (the
   tax-inclusive flag falls back to the store setting); `inventory.searchItemsWithStock` adds stock on hand (catalog
   never imports inventory). Inactive items are excluded unless requested.
8. **Prices:**
   - `rsl_items.mrp` is the current MRP (org-level). `rsl_store_items.selling_price` is the store selling price
     (tax-inclusive by default) with an optional `min_selling_price`.
   - Every change goes through `recordPriceChange()` → append to `rsl_item_price_history` + update the current value.
     Unchanged values add no row. Clearing a price updates the current value and the audit log, but adds no history row.
   - Posting a purchase records `purchase` price history and, when the line MRP differs, updates the MRP. The UI then
     offers to update the selling price.
   - Store pricing saves (form and bulk grid) send the store item `version` they started from (0 when there was none);
     a newer one raises `CONFLICT`.
9. **GST and HSN** on the item are defaults. Documents snapshot them per line. Changing them never alters posted docs.
10. Items, brands, categories, groups and units are **deactivated, not deleted**, once referenced.
11. Brand and group names are unique per org, category names per parent (case-insensitive). Categories nest at most
    5 levels without cycles. Organization units cannot reuse a system unit code; system units are read-only.

## 3. Tables
`rsl_units`, `rsl_brands`, `rsl_categories`, `rsl_item_groups`, `rsl_items`, `rsl_item_aliases`,
`rsl_item_unit_conversions`, `rsl_store_items`, `rsl_item_price_history`. Columns are in [04-database.md](../04-database.md) §5.2.

## 4. Screens and routes (`/app/[org]/[store]/…`)
| Route | Screen |
|---|---|
| `items` | Item list (search; filters: brand, category incl. subcategories, group, active. Columns follow the store profile, plus selling price. Low-stock filter and on hand arrive in P03) |
| `items/new`, `items/[itemId]` | Item form (tabs: Details · Pricing (this store) · Units · Aliases · Price history. Stock card in P03, image in P09) |
| `items/bulk-pricing` | Grid to update selling prices and reorder levels for many items (filter by brand or category) |
| `catalog/brands`, `catalog/categories`, `catalog/groups`, `catalog/units` | Master lists with dialogs (tabs) |

Nav (section Stock): **Items** (`catalog.read`, mobile bottom bar) and **Catalog setup** (`catalog.write`).

## 5. Public API (`index.ts`)
- **Items:** `createItem`, `updateItem`, `setItemActive`, `deactivateItem`, `activateItem`, `saveUnitConversion`,
  `removeUnitConversion`, `upsertStoreItem`, `bulkUpdateStorePricing`, `lockBaseUnits`, `listItems`, `getItem`,
  `getStoreCatalogProfile`.
- **Prices:** `recordPriceChange`, `getStoreItemPricing`, `listPriceHistory`.
- **Aliases and search:** `addAlias`, `removeAlias`, `resolveItemByAlias`, `listItemAliases`, `getAliasNoiseWords`,
  `searchItems`, `findItemIds`, `buildItemDisplayName`, `itemSearchText`, `normalizeAlias`.
- **Masters:** create/update functions and `list*` queries for brands, categories, groups and units.
- **Actions:** `*Action` exports of `item-actions.ts`, `masters-actions.ts`, `alias-actions.ts`,
  `preferences-actions.ts` (`updatePreferencesAction`, used by the org preferences page).
- **Screens:** `ItemsScreen`, `NewItemScreen`, `ItemScreen`, `BulkPricingScreen`, `ItemAliasesPanel`, the master managers.
- **Types:** `ItemSearchResult`, `StoreItemPricing`, `ItemDetail`, `ItemListRow`, option types in `types.ts`.

## 6. Permissions and entitlements
Read: `catalog.read`. Write: `catalog.write` (cashiers and viewers are read-only). Price history: `catalog.read`
(purchase rates need `cost.view`; rows follow the viewer's entry visibility).
Images: entitlement `media.item_images` + `media.upload`.

## 7. Edge cases
- The same alias text for the same supplier cannot point to two items. `resolveItemByAlias` sets `match` only for an exact
  alias or a single exact name; otherwise it returns candidates for the user to choose.
- Changing the base unit after movements exist is **blocked** (create a new item instead). The stock ledger sets
  `base_unit_locked` through `lockBaseUnits()`. Before that, unit conversions must be removed first.
- Deactivating an item with stock on hand → warning (allowed, P03). The item is hidden from POS search.

## 8. Code map
| Concern | File |
|---|---|
| Tables | `src/modules/catalog/schema.ts` |
| Input schemas (client-safe) | `src/modules/catalog/validators.ts` |
| Name builder, alias normalization, search terms | `src/modules/catalog/naming.ts` |
| Category tree rules (depth, cycles) | `src/modules/catalog/category-tree.ts` |
| Item, store pricing and unit conversion services | `src/modules/catalog/service/items.ts` |
| Price changes | `src/modules/catalog/service/prices.ts#recordPriceChange` |
| Alias service | `src/modules/catalog/service/aliases.ts` |
| Brand, category, group and unit services | `src/modules/catalog/service/masters.ts` |
| Search and ranking | `src/modules/catalog/queries/search.ts#searchItems` |
| Rebuilding search text and aliases | `src/modules/catalog/service/search-text.ts` |
| Saving preferences (settings + reindex) | `src/modules/catalog/service/preferences.ts#updatePreferences` |
| Other read queries | `src/modules/catalog/queries/{items,prices,aliases,masters}.ts` |
| Actions | `src/modules/catalog/{item-actions,masters-actions,alias-actions,preferences-actions}.ts` |
| UI | `src/modules/catalog/components/{items,masters,aliases}/`, `src/components/shared/item-combobox.tsx` |
| Routes | `src/app/(tenant)/app/[orgSlug]/[storeCode]/items/**`, `…/catalog/**` |
| Browser journeys | `tests/e2e/catalog.spec.ts` |
