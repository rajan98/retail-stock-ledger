# Module: Inventory

**Folder:** `src/modules/inventory` · **Phase:** 03 · **Level:** store

## 1. Purpose
Own the **stock ledger** (the only writer of `rsl_stock_movements` and `rsl_stock_balances`), WAC costing, opening stock,
adjustments, physical counts and stock views. Phase 03 also delivers the shared document infrastructure (numbering,
period lock, lifecycle guard, tax engine, lines editor) used by every later document module.

## 2. Business rules
1. `recordStockMovements(tx, ctx, movements[])` is the **only** way to change stock. It:
   1. sorts movements by `item_id` and locks balance rows (`INSERT … ON CONFLICT DO NOTHING`, then `SELECT … FOR UPDATE`);
   2. applies the negative stock policy (`inventory.negative_stock_policy`): `block` → `INSUFFICIENT_STOCK`, `warn` → the action
      must pass `confirmNegative: true`, otherwise it returns `INSUFFICIENT_STOCK` with details;
   3. computes WAC per [02-domain-model.md](../02-domain-model.md) §4 and writes the movement with
      `balance_qty_after` and `avg_cost_after`;
   4. updates `rsl_stock_balances` (qty, avg, value, last purchase/sale info).
2. Items with `track_stock=false` (services, e.g. tinting charge) never produce movements.
3. `reverseStockForDocument()` writes mirror movements (`reverses_movement_id`) at the original unit costs.
4. **Opening stock** = a `stock_adjustment` with reason `opening` and a unit cost per line (required). It can be imported (Phase 10).
5. **Adjustments:** reasons `damage | expired | theft_loss | internal_use | sample | found | correction | opening`.
   Out-lines use the current avg cost. In-lines need a unit cost when there is no avg yet (otherwise they default to avg).
6. **Stock count:** create a count (scope: all, category, brand or custom list) → it snapshots `system_qty` → staff enter
   `counted_qty` (mobile-friendly) → review differences with value impact → post → one `count_in`/`count_out` movement per
   difference (cost = avg). Sales during an open count are allowed. The difference is computed against the
   **snapshot plus the movements since the snapshot** for the counted items (so concurrent sales don't distort it).
7. **Low stock:** `qty_on_hand ≤ reorder_level`. **Out:** `≤ 0`. **Negative:** `< 0`. **Dead stock:** qty > 0 and no sale
   in `inventory.dead_stock_days`.
8. `reconcileBalances(storeId)` recomputes balances from movements and reports mismatches (it does not silently fix them unless `apply=true`).

## 3. Tables
`rsl_stock_movements`, `rsl_stock_balances`, `rsl_stock_adjustments`, `rsl_stock_adjustment_lines`,
`rsl_stock_counts`, `rsl_stock_count_lines`. Phase 03 also adds the core tables `rsl_document_sequences` and `rsl_day_closings`.

## 4. Screens and routes
| Route | Screen |
|---|---|
| `stock` | Stock list (on hand, value*, status chips, filters) |
| `stock/[itemId]` | Item stock card: movements with running balance and a link to each source document |
| `stock/adjustments`, `stock/adjustments/new`, `stock/adjustments/[id]` | Adjustments (uses `DocumentLinesEditor`) |
| `stock/opening` | Opening stock entry (grid of items + qty + cost) |
| `stock/counts`, `stock/counts/new`, `stock/counts/[id]` | Physical counts (count entry mode for mobile) |

## 5. Public API
`recordStockMovements`, `reverseStockForDocument`, `getStockOnHand`, `searchItemsWithStock`, `getStockList`, `getItemStockCard`,
`createAdjustment`, `postAdjustment`, `cancelAdjustment`, `createCount`, `saveCountEntries`, `postCount`,
`reconcileBalances`, types `MovementInput`, `StockBalance`.

## 6. Permissions
`stock.read`, `stock.adjust`, `stock.count`, `cost.view` (cost columns).

## 7. Code map
| Concern | File |
|---|---|
| Ledger writer and WAC | `src/modules/inventory/ledger.ts` |
| WAC pure math | `src/modules/inventory/wac.ts` (unit tested) |
| Adjustments / counts | `src/modules/inventory/service/adjustments.ts`, `service/counts.ts` |
| Queries | `src/modules/inventory/queries.ts` |
| Reconcile script | `scripts/reconcile-stock.ts` |
| Routes | `src/app/(tenant)/app/[orgSlug]/[storeCode]/stock/**` |
