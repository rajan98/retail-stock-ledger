// Public API of the inventory module. Server code only: client components inside this module import
// ./adjustment-actions, ./count-actions, ./stock-actions, ./validators and ./types directly.
export * from "./types";
export * from "./validators";

export {
  recordStockMovements,
  reverseStockForDocument,
  type ReverseStockOptions,
  type StockContext,
  type StockMovement,
} from "./ledger";
export * from "./service/adjustments";
export * from "./service/counts";

export { getAdjustment, listAdjustments, listItemUnitOptions } from "./queries/adjustments";
export { getStockOnHand, reconcileBalances, type BalanceMismatch } from "./queries/balances";
export { getCount, listCounts } from "./queries/counts";
export {
  findItemsWithHiddenMovements,
  listDocumentMovements,
  listItemMovements,
  type StockMovementRow,
} from "./queries/movements";
export { searchItemsWithStock } from "./queries/search-with-stock";
export {
  getItemStockCard,
  getOnHandQuantities,
  getStockList,
  listLowStockItemIds,
  stockStatusOf,
  type ItemStockCard,
  type StockListRow,
} from "./queries/stock";

export * from "./adjustment-actions";
export * from "./count-actions";
export * from "./stock-actions";

export {
  AdjustmentScreen,
  AdjustmentsScreen,
  NewAdjustmentScreen,
  OpeningStockScreen,
} from "./components/adjustments/screens";
export { CountScreen, CountsScreen, NewCountScreen } from "./components/counts/screens";
export { StockCardScreen, StockListScreen } from "./components/stock/screens";
