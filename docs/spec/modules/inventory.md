# Module: Inventory

**Folder:** `src/modules/inventory` · **Phase:** 03 · **Level:** store

## 1. Purpose
Own the **stock ledger** (the only writer of `rsl_stock_movements` and `rsl_stock_balances`), WAC costing, opening stock,
adjustments, physical counts and stock views. Phase 03 also delivers the shared document infrastructure (numbering,
period lock, lifecycle guard, tax engine, lines editor) used by every later document module.

## 2. Business rules
1. `recordStockMovements(tx, ctx, movements, options)` is the **only** way to change stock (`options`: document type and
   id, business date, entry visibility, `confirmNegative`). It:
   1. locks the balance rows ordered by `item_id` (`INSERT … ON CONFLICT DO NOTHING`, then `SELECT … FOR UPDATE`);
   2. applies the negative stock policy (`inventory.negative_stock_policy`) to each item's quantity after all of the
      document's lines: `block` → `INSUFFICIENT_STOCK`, `warn` → the action must pass `confirmNegative: true`, otherwise
      `INSUFFICIENT_STOCK` with `details.canConfirm` and the items;
   3. computes WAC per [02-domain-model.md](../02-domain-model.md) §4 and writes the movement with
      `balance_qty_after` and `avg_cost_after`;
   4. updates `rsl_stock_balances` (qty, avg, value, last purchase/sale info) and calls `lockBaseUnits()`.
2. Items with `track_stock=false` (services, e.g. tinting charge) never produce movements. Base units that do not allow
   decimals take only whole quantities (also checked when entering counts).
3. `reverseStockForDocument()` writes mirror movements (`reverses_movement_id`, swapped `qty_in`/`qty_out`, same type)
   at the original unit costs. Reports grouped by movement type must net them.
4. **Opening stock** = a `stock_adjustment` with reason `opening` and a unit cost per line (required), numbered as
   `opening_stock` (`OS`). It can be imported (Phase 10).
5. **Adjustments:** reasons `damage | expired | theft_loss | internal_use | sample | found | correction | opening`.
   Out-lines use the current avg cost. In-lines need a unit cost when there is no avg yet (otherwise they default to avg).
   `unit_cost` is per base unit. Drafts are versioned; posted documents can only be cancelled (with a reason).
6. **Stock count:** create a count (scope: all, category incl. subcategories, brand or custom list; active tracked items)
   → it snapshots `system_qty` → staff enter `counted_qty` (mobile-friendly; each field saves about a second after
   leaving it, and each save records `expected_qty` = on hand at that moment and `difference = counted − expected`, so
   later sales don't distort it) → review differences with value impact → post → one `count_in`/`count_out` movement per
   difference at avg cost (else last purchase rate, else 0 for never-costed items). Uncounted lines do not change stock.
   Posting refuses lines that another count corrected after they were counted (clear and count them again) and lines of
   items that stopped tracking stock. Saving entries raises the count's version.
7. **Status:** `negative` (< 0), `out` (≤ 0), `low` (≤ reorder level). The `low` filter includes out and negative items;
   each row shows the worst status. **Dead stock** (qty > 0, no sale in `inventory.dead_stock_days`) arrives with P08.
8. `reconcileBalances(storeId)` recomputes balances from movements and reports mismatches (`pnpm rsl:reconcile-stock
   <org> <store>`; fixes only with `--apply`, audited).
9. **Restricted views (spec 11 §3):** quantities on hand are real; when an item has movements outside the viewer's
   entry view, its cost, value, average and running balance are hidden. Posting a document uses the document's class.

## 3. Tables
`rsl_stock_movements`, `rsl_stock_balances`, `rsl_stock_adjustments`, `rsl_stock_adjustment_lines`,
`rsl_stock_counts`, `rsl_stock_count_lines`. Phase 03 also adds the core tables `rsl_document_sequences` and `rsl_day_closings`.

## 4. Screens and routes
| Route | Screen |
|---|---|
| `stock` | Stock list (on hand, avg cost and value with `cost.view`, status chips, filters). Sorting by value is not offered |
| `stock/[itemId]` | Item stock card: movements with running balance and a link to each source document |
| `stock/adjustments`, `stock/adjustments/new`, `stock/adjustments/[id]` | Adjustments (`DocumentLinesEditor`; posted view with ledger effects and history) |
| `stock/opening` | Opening stock entry (items + qty + cost) |
| `stock/counts`, `stock/counts/new`, `stock/counts/[id]` | Physical counts (mobile count entry, review, post) |

The item list adds **On hand** and a low-stock filter (the items route composes catalog and inventory). Nav (section
Stock): Stock (`stock.read`, mobile bottom bar), Adjustments (`stock.adjust`), Stock counts (`stock.count`).

## 5. Public API
- Ledger: `recordStockMovements`, `reverseStockForDocument`, `getStockOnHand`, `reconcileBalances`,
  `listItemMovements`, `listDocumentMovements`, `findItemsWithHiddenMovements`.
- Views: `getStockList`, `getItemStockCard`, `getOnHandQuantities`, `listLowStockItemIds`, `searchItemsWithStock`.
- Adjustments: `createAdjustment`, `updateAdjustment`, `deleteAdjustment`, `postAdjustment`, `cancelAdjustment`,
  `listAdjustments`, `getAdjustment`, `listItemUnitOptions`.
- Counts: `createCount`, `saveCountEntries`, `postCount`, `cancelCount`, `deleteCount`, `listCounts`, `getCount`.
- Actions: `adjustment-actions.ts`, `count-actions.ts`, `stock-actions.ts`. Screens for the routes.
- Types: `MovementInput`, `RecordStockOptions`, `StockBalance`, `InsufficientStockDetails`.

## 6. Permissions
`stock.read` (view), `stock.adjust` (adjustments; create, post, cancel and delete counts), `stock.count` (enter counted
quantities, including cashiers), `cost.view` (cost and value).

## 7. Code map
| Concern | File |
|---|---|
| Ledger writer | `src/modules/inventory/ledger.ts` |
| WAC pure math | `src/modules/inventory/wac.ts` (unit tested) |
| Adjustments / counts | `src/modules/inventory/service/{adjustments,counts}.ts` |
| Queries | `src/modules/inventory/queries/{balances,movements,stock,adjustments,counts,search-with-stock}.ts` |
| Actions | `src/modules/inventory/{adjustment-actions,count-actions,stock-actions}.ts` |
| UI | `src/modules/inventory/components/{adjustments,counts,stock}/`, `src/components/shared/document/` |
| Reconcile script | `scripts/reconcile-stock.ts` |
| Invariants for tests | `tests/helpers/ledger-invariants.ts` |
| Routes | `src/app/(tenant)/app/[orgSlug]/[storeCode]/stock/**` |
| Browser journeys | `tests/e2e/inventory.spec.ts` |
