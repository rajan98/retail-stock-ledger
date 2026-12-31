// Item master tables (spec modules/catalog, spec 04 §5.2). Organization-level; store pricing in rsl_store_items.
import { sql } from "drizzle-orm";
import { boolean, check, foreignKey, index, integer, text, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import {
  bizDate,
  entryVisibility,
  entryVisibilityCheck,
  enumCheck,
  enumText,
  factor,
  id,
  money,
  pct,
  qty,
  rate,
  stdColumns,
  ts,
  versionColumn,
} from "@/core/db/columns";
import { rsl } from "@/core/db/rsl-schema";
import { organizations, stores } from "@/core/tenancy/schema";
import { ALIAS_SOURCES, PRICE_SOURCES, PRICE_TYPES } from "./types";

const orgId = () =>
  uuid("org_id")
    .notNull()
    .references(() => organizations.id);

export const units = rsl.table(
  "rsl_units",
  {
    id: id(),
    // Null for system units shared by every organization.
    orgId: uuid("org_id").references(() => organizations.id),
    code: text("code").notNull(),
    name: text("name").notNull(),
    allowsDecimal: boolean("allows_decimal").notNull().default(false),
    isActive: boolean("is_active").notNull().default(true),
    ...stdColumns(),
  },
  (t) => [unique("rsl_uq_units_org_code").on(t.orgId, t.code).nullsNotDistinct()],
);

export const brands = rsl.table(
  "rsl_brands",
  {
    id: id(),
    orgId: orgId(),
    name: text("name").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    ...stdColumns(),
  },
  (t) => [uniqueIndex("rsl_uq_brands_org_name").on(t.orgId, sql`lower(${t.name})`)],
);

export const categories = rsl.table(
  "rsl_categories",
  {
    id: id(),
    orgId: orgId(),
    parentId: uuid("parent_id"),
    name: text("name").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    /** Suggested GST rate of new items in this category. */
    defaultGstRate: pct("default_gst_rate"),
    isActive: boolean("is_active").notNull().default(true),
    ...stdColumns(),
  },
  (t) => [
    uniqueIndex("rsl_uq_categories_org_parent_name").on(
      t.orgId,
      sql`coalesce(${t.parentId}, '00000000-0000-0000-0000-000000000000'::uuid)`,
      sql`lower(${t.name})`,
    ),
    foreignKey({ name: "rsl_categories_parent_fk", columns: [t.parentId], foreignColumns: [t.id] }),
  ],
);

export const itemGroups = rsl.table(
  "rsl_item_groups",
  {
    id: id(),
    orgId: orgId(),
    name: text("name").notNull(),
    brandId: uuid("brand_id").references(() => brands.id),
    categoryId: uuid("category_id").references(() => categories.id),
    isActive: boolean("is_active").notNull().default(true),
    ...stdColumns(),
  },
  (t) => [uniqueIndex("rsl_uq_item_groups_org_name").on(t.orgId, sql`lower(${t.name})`)],
);

export const items = rsl.table(
  "rsl_items",
  {
    id: id(),
    orgId: orgId(),
    sku: text("sku").notNull(),
    name: text("name").notNull(),
    brandId: uuid("brand_id").references(() => brands.id),
    categoryId: uuid("category_id").references(() => categories.id),
    itemGroupId: uuid("item_group_id").references(() => itemGroups.id),
    shade: text("shade"),
    packSize: qty("pack_size"),
    packUnitId: uuid("pack_unit_id").references(() => units.id),
    baseUnitId: uuid("base_unit_id")
      .notNull()
      .references(() => units.id),
    hsnCode: text("hsn_code"),
    gstRate: pct("gst_rate").notNull(),
    mrp: money("mrp"),
    trackStock: boolean("track_stock").notNull().default(true),
    baseUnitLocked: boolean("base_unit_locked").notNull().default(false),
    description: text("description"),
    /** Foreign key added with media in P09. */
    imageMediaId: uuid("image_media_id"),
    barcode: text("barcode"),
    isActive: boolean("is_active").notNull().default(true),
    /** Normalized name, brand and shade for fuzzy search (catalog/naming.ts#itemSearchText). */
    searchText: text("search_text").notNull(),
    version: versionColumn(),
    ...stdColumns(),
  },
  (t) => [
    unique("rsl_uq_items_org_sku").on(t.orgId, t.sku),
    index("rsl_idx_items_org_name").on(t.orgId, t.name),
    index("rsl_idx_items_search_trgm").using("gin", sql`${t.searchText} gin_trgm_ops`),
    index("rsl_idx_items_brand_id").on(t.brandId),
    index("rsl_idx_items_category_id").on(t.categoryId),
    index("rsl_idx_items_item_group_id").on(t.itemGroupId),
    check("rsl_ck_items_pack_size", sql`${t.packSize} is null or ${t.packSize} > 0`),
    check("rsl_ck_items_gst_rate", sql`${t.gstRate} between 0 and 100`),
  ],
);

export const itemAliases = rsl.table(
  "rsl_item_aliases",
  {
    id: id(),
    orgId: orgId(),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    /** Foreign key added with suppliers in P04. */
    supplierId: uuid("supplier_id"),
    alias: text("alias").notNull(),
    aliasNormalized: text("alias_normalized").notNull(),
    source: enumText("source", ALIAS_SOURCES).notNull().default("manual"),
    createdBy: uuid("created_by"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    unique("rsl_uq_item_aliases_org_supplier_alias").on(t.orgId, t.supplierId, t.aliasNormalized).nullsNotDistinct(),
    index("rsl_idx_item_aliases_item_id").on(t.itemId),
    index("rsl_idx_item_aliases_trgm").using("gin", sql`${t.aliasNormalized} gin_trgm_ops`),
    enumCheck("rsl_ck_item_aliases_source", t.source, ALIAS_SOURCES),
  ],
);

export const itemUnitConversions = rsl.table(
  "rsl_item_unit_conversions",
  {
    id: id(),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    unitId: uuid("unit_id")
      .notNull()
      .references(() => units.id),
    factorToBase: factor("factor_to_base").notNull(),
    isPurchaseDefault: boolean("is_purchase_default").notNull().default(false),
    isSaleDefault: boolean("is_sale_default").notNull().default(false),
  },
  (t) => [
    unique("rsl_uq_item_unit_conversions_item_unit").on(t.itemId, t.unitId),
    check("rsl_ck_item_unit_conversions_factor", sql`${t.factorToBase} > 0`),
  ],
);

export const storeItems = rsl.table(
  "rsl_store_items",
  {
    id: id(),
    orgId: orgId(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id),
    sellingPrice: rate("selling_price"),
    priceIncludesTax: boolean("price_includes_tax").notNull().default(true),
    minSellingPrice: rate("min_selling_price"),
    reorderLevel: qty("reorder_level"),
    reorderQty: qty("reorder_qty"),
    rackLocation: text("rack_location"),
    isListed: boolean("is_listed").notNull().default(true),
    version: versionColumn(),
    ...stdColumns(),
  },
  (t) => [
    unique("rsl_uq_store_items_store_item").on(t.storeId, t.itemId),
    index("rsl_idx_store_items_item_id").on(t.itemId),
  ],
);

// Append-only (trigger).
export const itemPriceHistory = rsl.table(
  "rsl_item_price_history",
  {
    id: id(),
    orgId: orgId(),
    storeId: uuid("store_id").references(() => stores.id),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id),
    priceType: enumText("price_type", PRICE_TYPES).notNull(),
    oldValue: rate("old_value"),
    newValue: rate("new_value").notNull(),
    effectiveDate: bizDate("effective_date").notNull(),
    sourceDocType: text("source_doc_type"),
    sourceDocId: uuid("source_doc_id"),
    /** Foreign key added with suppliers in P04. */
    supplierId: uuid("supplier_id"),
    source: enumText("source", PRICE_SOURCES).notNull(),
    changedBy: uuid("changed_by"),
    entryVisibility: entryVisibility(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("rsl_idx_item_price_history_item_created").on(t.itemId, t.createdAt),
    enumCheck("rsl_ck_item_price_history_price_type", t.priceType, PRICE_TYPES),
    enumCheck("rsl_ck_item_price_history_source", t.source, PRICE_SOURCES),
    entryVisibilityCheck("rsl_ck_item_price_history_entry_visibility", t.entryVisibility),
  ],
);
