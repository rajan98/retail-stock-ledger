// Public API of the catalog module. Server code only: client components inside this module import
// ./item-actions, ./masters-actions, ./alias-actions, ./validators and ./types directly.
export * from "./types";
export * from "./validators";
export { buildItemDisplayName, itemSearchText, normalizeAlias } from "./naming";

export * from "./service/aliases";
export * from "./service/items";
export * from "./service/masters";
export { getStoreItemPricing, recordPriceChange, type PriceChange } from "./service/prices";

export { getAliasNoiseWords, listItemAliases, type ItemAlias } from "./queries/aliases";
export {
  categoryTree,
  getItem,
  getStoreCatalogProfile,
  listItems,
  type ItemDetail,
  type ItemListRow,
} from "./queries/items";
export { listBrands, listCategories, listItemGroups, listUnits } from "./queries/masters";
export { listPriceHistory, type PriceHistoryRow } from "./queries/prices";
export { findItemIds, searchItems } from "./queries/search";

export * from "./alias-actions";
export * from "./item-actions";
export * from "./masters-actions";
export * from "./preferences-actions";

export { ItemAliasesPanel } from "./components/aliases/item-aliases-panel";
export { BulkPricingScreen, ItemScreen, ItemsScreen, NewItemScreen } from "./components/items/screens";
export * from "./components/masters";
