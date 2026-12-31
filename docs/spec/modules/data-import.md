# Module: Data import and onboarding

**Folder:** `src/modules/data-import` · **Phase:** 10 · **Level:** org/store

## 1. Purpose
Get a new organization live quickly from its existing spreadsheets: masters, opening stock and opening balances. Also
provide a repeatable procedure for messy legacy ledgers (like the one analyzed in
[01-legacy-ledger-analysis.md](../01-legacy-ledger-analysis.md)).

## 2. Import types and templates
Templates (XLSX + CSV) are downloadable from the wizard and generated from the same column definitions as the validators.

| Type | Columns (required in **bold**) | Effect |
|---|---|---|
| `items` | **name**, brand, category, item group, shade, pack size, pack unit, **base unit**, HSN, **GST %**, MRP, selling price, reorder level, SKU, aliases (pipe-separated) | creates/updates items (+ store pricing for the chosen store) + aliases + brands/categories/groups on the fly |
| `suppliers` | **name**, phone, GSTIN, state, address, payment terms days | creates/updates suppliers |
| `customers` | **name**, phone, type, GSTIN, credit enabled, credit limit | creates/updates customers |
| `opening_stock` | **item (SKU or name/alias)**, **qty**, **unit cost** | one `opening` adjustment per import for the store |
| `opening_balances` | **party type**, **party name**, **amount**, **direction** (payable/receivable/advance), as-of date | `rsl_party_opening_balances` |
| `price_history` | **item**, supplier, **date**, **purchase rate**, MRP | `rsl_item_price_history` with source `legacy_import` (no stock or money effect) |

## 3. Wizard flow
1. **Upload** XLSX/CSV → parsed **in the browser** (SheetJS) → the first 5 rows are previewed.
2. **Map columns** (auto-match by header synonyms, editable, mapping remembered per org + type).
3. **Validate**: rows are sent in batches of 500 to `validateImportBatch` → row-level errors and warnings. Items are resolved
   via `resolveItemByAlias` with candidate suggestions. The user fixes the file or picks candidates in the UI.
4. **Commit**: `commitImportBatch` runs per batch in a transaction. Masters are idempotent (upsert by SKU or normalized name).
   Opening stock and balances are **posted documents** (cancellable).
5. **Report**: `rsl_import_jobs` stores counts and errors. The error rows can be downloaded as XLSX.

## 4. Rules
- Imports require `import.run` + entitlement `import.enabled`.
- Opening stock and balances need the go-live date. They are blocked if regular documents exist before that date for the store
  (to keep history consistent).
- Never store the uploaded file on the server. Only the job summary and errors are kept.
- Large files: the client throttles batches. If the browser tab is closed mid-commit, completed batches stay committed and the job shows partial progress.

## 5. Legacy ledger migration (procedure for AI + human)
Follow the [rsl-client-data-import skill](../../../.github/skills/rsl-client-data-import/SKILL.md):
1. Put the client file in `data/<client>/` (git-ignored).
2. Run the extraction script `scripts/import/legacy-ledger-extract.ts` (created in Phase 10). It parses block-structured supplier sheets → `items_candidates.csv` (unique particulars with normalized names, a proposed brand, pack size and unit, plus all
   original spellings as aliases), `suppliers.csv`, `price_history.csv` (date, supplier, item text, rate, MRP), and
   `anomalies.csv` (bad dates, text amounts, duplicates, rate outliers).
3. A human reviews and merges duplicates in `items_candidates.csv`.
4. Import order: suppliers → items → price history → (go-live day) physical count → opening stock → opening balances
   (confirmed with each supplier's statement).

## 6. Code map
| Concern | File |
|---|---|
| Template column definitions | `src/modules/data-import/templates.ts` |
| Client parser | `src/modules/data-import/client/parse.ts` |
| Validation and commit | `src/modules/data-import/service/*.ts` (one per type) |
| Wizard UI | `src/modules/data-import/components/wizard/*` |
| Legacy extractor | `scripts/import/legacy-ledger-extract.ts` |
| Routes | `src/app/(tenant)/app/[orgSlug]/settings/import/**` |
