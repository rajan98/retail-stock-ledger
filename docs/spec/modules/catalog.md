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
2. Required fields: name (auto-suggested by `buildItemDisplayName`, editable), base unit, GST rate (default from the
   category if set, else 18), and `track_stock` (default true). SKU is auto-generated (`ITM-000001`, per org) when blank.
3. `buildItemDisplayName({brand, group|name, shade, packSize, packUnit})` → `"Fevicol Marine NF 2 KG"`. It is used in
   forms, import and print, so the format is consistent everywhere.
4. **Pack size vs base unit:** base unit is how stock is counted (PCS for a 4 L can, BAG for a 40 kg bag, KG for loose
   cement). `pack_size` + `pack_unit` describe the content of one base unit (4 LTR) and drive "cost per litre/kg" display.
5. **Unit conversions** (optional): extra purchase/sale units with a factor to base (BOX = 12 PCS). Lines store
   `conversion_factor` so history is stable if conversions change later.
6. **Aliases:** `normalizeAlias()` lowercases, trims, collapses spaces, unifies unit spellings (`ltr|liter|litre|lit|l → l`,
   `kgs|kg → kg`, `gms|gm|g → g`, `ml → ml`), strips punctuation, and removes the brand noise words in setting `catalog.alias_noise_words`.
   An alias can be global or tied to a supplier. Posting a purchase line with a new supplier text for an item
   **auto-creates** a supplier alias (source `purchase`).
7. **Search** (`searchItems`): ranks exact SKU > exact alias (same supplier) > trigram similarity on name/alias > brand
   match. Returns the store selling price; `inventory.searchItemsWithStock` adds stock on hand (catalog never imports
   inventory). Inactive items are excluded unless requested.
8. **Prices:**
   - `rsl_items.mrp` is the current MRP (org-level). `rsl_store_items.selling_price` is the store selling price
     (tax-inclusive by default) with an optional `min_selling_price`.
   - Every change goes through `recordPriceChange()` → append to `rsl_item_price_history` + update the current value.
   - Posting a purchase records `purchase` price history and, when the line MRP differs, updates the MRP. The UI then
     offers to update the selling price.
9. **GST and HSN** on the item are defaults. Documents snapshot them per line. Changing them never alters posted docs.
10. Items, brands, categories, groups and units are **deactivated, not deleted**, once referenced.
11. Brand, category and group names are unique per org (case-insensitive).

## 3. Tables
`rsl_units`, `rsl_brands`, `rsl_categories`, `rsl_item_groups`, `rsl_items`, `rsl_item_aliases`,
`rsl_item_unit_conversions`, `rsl_store_items`, `rsl_item_price_history`. Columns are in [04-database.md](../04-database.md) §5.2.

## 4. Screens and routes (`/app/[org]/[store]/…`)
| Route | Screen |
|---|---|
| `items` | Item list (filters: brand, category, group, active, low stock. Columns include on hand and selling price) |
| `items/new`, `items/[id]` | Item form (tabs: Details · Pricing (this store) · Units · Aliases · Price history · Stock card link · Image if enabled) |
| `items/bulk-pricing` | Grid to update selling prices and reorder levels for many items (filter by brand or category) |
| `catalog/brands`, `catalog/categories`, `catalog/groups`, `catalog/units` | Simple master lists with dialogs |

## 5. Public API (`index.ts`)
`createItem`, `updateItem`, `deactivateItem`, `upsertStoreItem`, `bulkUpdateStorePricing`, `addAlias`, `removeAlias`,
`searchItems`, `resolveItemByAlias`, `lockBaseUnits`, `recordPriceChange`, `getStoreItemPricing`, `buildItemDisplayName`, `normalizeAlias`,
types `Item`, `StoreItem`, `ItemSearchResult`.

## 6. Permissions and entitlements
Read: `catalog.read`. Write: `catalog.write`. Price history: `catalog.read` (purchase rates need `cost.view`).
Images: entitlement `media.item_images` + `media.upload`.

## 7. Edge cases
- The same alias text maps to two items → the latest supplier-specific alias wins and the UI shows a candidate list.
- Changing the base unit after movements exist is **blocked** (create a new item instead). The stock ledger sets
  `base_unit_locked` through `lockBaseUnits()`.
- Deactivating an item with stock on hand → warning (allowed). The item is hidden from POS search.

## 8. Code map
| Concern | File |
|---|---|
| Tables | `src/modules/catalog/schema.ts` |
| Name builder, alias normalization | `src/modules/catalog/naming.ts` |
| Search | `src/modules/catalog/queries.ts#searchItems` |
| Services | `src/modules/catalog/service.ts` |
| Actions | `src/modules/catalog/actions.ts` |
| UI | `src/modules/catalog/components/*`, shared `ItemCombobox` |
| Routes | `src/app/(tenant)/app/[orgSlug]/[storeCode]/items/**`, `…/catalog/**` |
