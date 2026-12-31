// Store presentation presets (spec 11 §4). Client-safe. Presentation only: profiles never hide required form
// fields, grant permissions or change stock and tax rules.
import { z } from "zod";

export const STORE_PROFILES = ["general", "hardware", "paint", "electronics", "custom"] as const;
export type StoreProfile = (typeof STORE_PROFILES)[number];

export const STORE_PROFILE_LABELS: Record<StoreProfile, string> = {
  general: "General",
  hardware: "Hardware",
  paint: "Paint",
  electronics: "Electronics",
  custom: "Custom",
};

/** Optional columns of catalog lists. Their ids are also the fields whose labels a store may change. */
export const CATALOG_COLUMNS = ["sku", "brand", "shade", "pack_size", "unit", "pack_conversion", "hsn", "mrp"] as const;
export type CatalogColumn = (typeof CATALOG_COLUMNS)[number];

export const CATALOG_COLUMN_LABELS: Record<CatalogColumn, string> = {
  sku: "SKU",
  brand: "Brand",
  shade: "Shade",
  pack_size: "Pack size",
  unit: "Unit",
  pack_conversion: "Pack conversion",
  hsn: "HSN code",
  mrp: "MRP",
};

/** Store dashboard cards (analytics spec §3.1), in the default order. */
export const DASHBOARD_CARDS = [
  "today_sales",
  "bill_count",
  "gross_profit",
  "payment_modes",
  "cash_in_drawer",
  "receivables",
  "payables",
  "stock_value",
  "low_stock",
  "sales_trend",
  "top_items",
  "alerts",
] as const;
export type DashboardCard = (typeof DASHBOARD_CARDS)[number];

export const DASHBOARD_CARD_LABELS: Record<DashboardCard, string> = {
  today_sales: "Today's sales",
  bill_count: "Bills and average value",
  gross_profit: "Gross profit",
  payment_modes: "Payment modes",
  cash_in_drawer: "Expected cash in drawer",
  receivables: "Receivables",
  payables: "Payables",
  stock_value: "Stock value",
  low_stock: "Low and negative stock",
  sales_trend: "Sales trend",
  top_items: "Top items",
  alerts: "Alerts",
};

export const storeProfileOverridesSchema = z.strictObject({
  /** Explicitly shown (true) or hidden (false) columns. */
  columns: z.partialRecord(z.enum(CATALOG_COLUMNS), z.boolean()).optional(),
  fieldLabels: z.partialRecord(z.enum(CATALOG_COLUMNS), z.string().trim().min(1).max(40)).optional(),
  /** Cards listed here come first, in this order; the rest follow in the default order. */
  dashboardCards: z
    .array(z.enum(DASHBOARD_CARDS))
    .max(DASHBOARD_CARDS.length)
    .refine((cards) => new Set(cards).size === cards.length, "Each card can appear once")
    .optional(),
});
export type StoreProfileOverrides = z.infer<typeof storeProfileOverridesSchema>;

type Preset = { columns: readonly CatalogColumn[] };

const GENERAL: Preset = { columns: ["brand", "pack_size", "unit", "mrp"] };

// Visible columns, emphasized ones first.
const PRESETS: Record<StoreProfile, Preset> = {
  general: GENERAL,
  hardware: { columns: ["unit", "pack_conversion", "brand", "pack_size", "mrp"] },
  paint: { columns: ["shade", "pack_size", "brand", "unit", "mrp"] },
  electronics: { columns: ["sku", "brand", "unit", "mrp"] },
  custom: GENERAL,
};

export type ResolvedStoreProfile = {
  profile: StoreProfile;
  /** Visible optional columns, in display order. */
  columns: CatalogColumn[];
  fieldLabels: Record<CatalogColumn, string>;
  /** Every card, in display order. Filter by permissions before rendering. */
  dashboardCards: DashboardCard[];
};

/** Explicit store overrides win over the preset, which wins over the general defaults. */
export function resolveStoreProfile(
  profile: StoreProfile,
  overrides: StoreProfileOverrides = {},
): ResolvedStoreProfile {
  const preset = PRESETS[profile];
  const shown = (column: CatalogColumn) => overrides.columns?.[column] ?? preset.columns.includes(column);
  const added = CATALOG_COLUMNS.filter((column) => !preset.columns.includes(column));
  return {
    profile,
    columns: [...preset.columns, ...added].filter(shown),
    fieldLabels: { ...CATALOG_COLUMN_LABELS, ...overrides.fieldLabels },
    dashboardCards: [...new Set([...(overrides.dashboardCards ?? []), ...DASHBOARD_CARDS])],
  };
}
