// Client-safe enumerations and shapes of the catalog module.
export const PRICE_TYPES = ["mrp", "selling", "purchase"] as const;
export type PriceType = (typeof PRICE_TYPES)[number];

export const PRICE_SOURCES = ["manual", "purchase_post", "legacy_import"] as const;
export type PriceSource = (typeof PRICE_SOURCES)[number];

export const ALIAS_SOURCES = ["manual", "purchase", "import"] as const;
export type AliasSource = (typeof ALIAS_SOURCES)[number];

/** Units seeded for every installation (`org_id` null). Weight, volume and length allow decimals. */
export const SYSTEM_UNITS = [
  { code: "PCS", name: "Pieces", allowsDecimal: false },
  { code: "BAG", name: "Bag", allowsDecimal: false },
  { code: "BOX", name: "Box", allowsDecimal: false },
  { code: "SET", name: "Set", allowsDecimal: false },
  { code: "PAIR", name: "Pair", allowsDecimal: false },
  { code: "ROLL", name: "Roll", allowsDecimal: false },
  { code: "KG", name: "Kilogram", allowsDecimal: true },
  { code: "GM", name: "Gram", allowsDecimal: true },
  { code: "LTR", name: "Litre", allowsDecimal: true },
  { code: "ML", name: "Millilitre", allowsDecimal: true },
  { code: "MTR", name: "Metre", allowsDecimal: true },
] as const;

export const DEFAULT_GST_RATE = "18";

export type UnitOption = { id: string; code: string; name: string; allowsDecimal: boolean; isSystem: boolean };
export type BrandOption = { id: string; name: string; isActive: boolean };
export type CategoryOption = {
  id: string;
  name: string;
  parentId: string | null;
  /** "Paint › Primer" */
  path: string;
  defaultGstRate: string | null;
  isActive: boolean;
};
export type ItemGroupOption = {
  id: string;
  name: string;
  brandId: string | null;
  categoryId: string | null;
  isActive: boolean;
};

export type ItemSearchResult = {
  id: string;
  name: string;
  sku: string;
  brandName: string | null;
  shade: string | null;
  baseUnitCode: string;
  gstRate: string;
  mrp: string | null;
  /** This store's price, if set. */
  sellingPrice: string | null;
  priceIncludesTax: boolean;
  trackStock: boolean;
  /** The alias that matched, if the match came from one. */
  matchedAlias: string | null;
  /** Stock in this store (base unit), when inventory supplies it. */
  onHand?: string | null;
};

export type StoreItemPricing = {
  itemId: string;
  sellingPrice: string | null;
  priceIncludesTax: boolean;
  minSellingPrice: string | null;
  mrp: string | null;
  gstRate: string;
};
