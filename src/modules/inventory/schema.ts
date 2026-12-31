// Stock ledger, adjustments and physical counts (spec modules/inventory, spec 04 §5.3-5.4).
import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  foreignKey,
  index,
  integer,
  primaryKey,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import {
  bizDate,
  DOC_STATUSES,
  docColumns,
  entryVisibility,
  entryVisibilityCheck,
  enumCheck,
  enumText,
  factor,
  id,
  money,
  qty,
  rate,
  stdColumns,
  ts,
  versionColumn,
} from "@/core/db/columns";
import { rsl } from "@/core/db/rsl-schema";
import { DOC_TYPES } from "@/core/documents/types";
import { organizations, stores } from "@/core/tenancy/schema";
import { items, units } from "@/modules/catalog/schema";
import { ADJUSTMENT_REASONS, COUNT_SCOPES, LINE_DIRECTIONS, MOVEMENT_TYPES } from "./types";

const orgId = () =>
  uuid("org_id")
    .notNull()
    .references(() => organizations.id);
const storeId = () =>
  uuid("store_id")
    .notNull()
    .references(() => stores.id);
const itemId = () =>
  uuid("item_id")
    .notNull()
    .references(() => items.id);

/** The source of truth for stock. Append-only (trigger). */
export const stockMovements = rsl.table(
  "rsl_stock_movements",
  {
    id: id(),
    /** Insert order; movements of one item are serialized by the balance row lock. */
    seq: bigint("seq", { mode: "number" }).notNull().generatedAlwaysAsIdentity(),
    orgId: orgId(),
    storeId: storeId(),
    itemId: itemId(),
    movementType: enumText("movement_type", MOVEMENT_TYPES).notNull(),
    qtyIn: qty("qty_in").notNull().default("0"),
    qtyOut: qty("qty_out").notNull().default("0"),
    unitCost: rate("unit_cost").notNull(),
    value: money("value").notNull(),
    balanceQtyAfter: qty("balance_qty_after").notNull(),
    avgCostAfter: rate("avg_cost_after").notNull(),
    businessDate: bizDate("business_date").notNull(),
    docType: enumText("doc_type", DOC_TYPES).notNull(),
    docId: uuid("doc_id").notNull(),
    docLineId: uuid("doc_line_id"),
    reversesMovementId: uuid("reverses_movement_id"),
    entryVisibility: entryVisibility(),
    createdBy: uuid("created_by"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("rsl_idx_stock_movements_store_item_seq").on(t.storeId, t.itemId, t.seq),
    index("rsl_idx_stock_movements_doc").on(t.docType, t.docId),
    index("rsl_idx_stock_movements_item_id").on(t.itemId),
    // A movement is reversed at most once.
    uniqueIndex("rsl_uq_stock_movements_reverses").on(t.reversesMovementId),
    check(
      "rsl_ck_stock_movements_one_side",
      sql`${t.qtyIn} >= 0 and ${t.qtyOut} >= 0 and (${t.qtyIn} > 0) <> (${t.qtyOut} > 0)`,
    ),
    enumCheck("rsl_ck_stock_movements_type", t.movementType, MOVEMENT_TYPES),
    enumCheck("rsl_ck_stock_movements_doc_type", t.docType, DOC_TYPES),
    entryVisibilityCheck("rsl_ck_stock_movements_entry_visibility", t.entryVisibility),
  ],
);

/** Cache of the movements, updated in the same transaction by `recordStockMovements`. */
export const stockBalances = rsl.table(
  "rsl_stock_balances",
  {
    storeId: storeId(),
    itemId: itemId(),
    orgId: orgId(),
    qtyOnHand: qty("qty_on_hand").notNull().default("0"),
    avgCost: rate("avg_cost").notNull().default("0"),
    stockValue: money("stock_value").notNull().default("0"),
    lastPurchaseRate: rate("last_purchase_rate"),
    lastPurchaseDate: bizDate("last_purchase_date"),
    lastSaleDate: bizDate("last_sale_date"),
    lastMovementAt: ts("last_movement_at"),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "rsl_pk_stock_balances", columns: [t.storeId, t.itemId] }),
    index("rsl_idx_stock_balances_item_id").on(t.itemId),
    index("rsl_idx_stock_balances_org_id").on(t.orgId),
  ],
);

export const stockAdjustments = rsl.table(
  "rsl_stock_adjustments",
  {
    id: id(),
    orgId: orgId(),
    storeId: storeId(),
    ...docColumns(),
    adjustmentDate: bizDate("adjustment_date").notNull(),
    reason: enumText("reason", ADJUSTMENT_REASONS).notNull(),
    notes: text("notes"),
    entryVisibility: entryVisibility(),
    version: versionColumn(),
    ...stdColumns(),
  },
  (t) => [
    unique("rsl_uq_stock_adjustments_store_number").on(t.storeId, t.docNumber),
    index("rsl_idx_stock_adjustments_store_date").on(t.storeId, t.adjustmentDate),
    enumCheck("rsl_ck_stock_adjustments_status", t.status, DOC_STATUSES),
    enumCheck("rsl_ck_stock_adjustments_reason", t.reason, ADJUSTMENT_REASONS),
    entryVisibilityCheck("rsl_ck_stock_adjustments_entry_visibility", t.entryVisibility),
  ],
);

export const stockAdjustmentLines = rsl.table(
  "rsl_stock_adjustment_lines",
  {
    id: id(),
    adjustmentId: uuid("adjustment_id").notNull(),
    lineNo: integer("line_no").notNull(),
    itemId: itemId(),
    direction: enumText("direction", LINE_DIRECTIONS).notNull(),
    qty: qty("qty").notNull(),
    unitId: uuid("unit_id")
      .notNull()
      .references(() => units.id),
    conversionFactor: factor("conversion_factor").notNull(),
    baseQty: qty("base_qty").notNull(),
    /** Cost per base unit. */
    unitCost: rate("unit_cost"),
    notes: text("notes"),
  },
  (t) => [
    // Named: the generated name would exceed Postgres's 63 characters.
    foreignKey({
      name: "rsl_stock_adjustment_lines_adjustment_fk",
      columns: [t.adjustmentId],
      foreignColumns: [stockAdjustments.id],
    }).onDelete("cascade"),
    unique("rsl_uq_stock_adjustment_lines_no").on(t.adjustmentId, t.lineNo),
    index("rsl_idx_stock_adjustment_lines_item_id").on(t.itemId),
    enumCheck("rsl_ck_stock_adjustment_lines_direction", t.direction, LINE_DIRECTIONS),
    check("rsl_ck_stock_adjustment_lines_qty", sql`${t.qty} > 0 and ${t.baseQty} > 0 and ${t.conversionFactor} > 0`),
    check("rsl_ck_stock_adjustment_lines_cost", sql`${t.unitCost} is null or ${t.unitCost} >= 0`),
  ],
);

export const stockCounts = rsl.table(
  "rsl_stock_counts",
  {
    id: id(),
    orgId: orgId(),
    storeId: storeId(),
    ...docColumns(),
    countDate: bizDate("count_date").notNull(),
    scope: enumText("scope", COUNT_SCOPES).notNull(),
    /** Category or brand id for those scopes. */
    scopeRef: uuid("scope_ref"),
    notes: text("notes"),
    entryVisibility: entryVisibility(),
    version: versionColumn(),
    ...stdColumns(),
  },
  (t) => [
    unique("rsl_uq_stock_counts_store_number").on(t.storeId, t.docNumber),
    index("rsl_idx_stock_counts_store_date").on(t.storeId, t.countDate),
    enumCheck("rsl_ck_stock_counts_status", t.status, DOC_STATUSES),
    enumCheck("rsl_ck_stock_counts_scope", t.scope, COUNT_SCOPES),
    entryVisibilityCheck("rsl_ck_stock_counts_entry_visibility", t.entryVisibility),
  ],
);

export const stockCountLines = rsl.table(
  "rsl_stock_count_lines",
  {
    id: id(),
    countId: uuid("count_id")
      .notNull()
      .references(() => stockCounts.id, { onDelete: "cascade" }),
    itemId: itemId(),
    /** On hand when the count was started. */
    systemQty: qty("system_qty").notNull(),
    countedQty: qty("counted_qty"),
    /** On hand when the quantity was entered; the difference is taken against this. */
    expectedQty: qty("expected_qty"),
    differenceQty: qty("difference_qty"),
    unitCost: rate("unit_cost"),
    countedBy: uuid("counted_by"),
    countedAt: ts("counted_at"),
  },
  (t) => [
    unique("rsl_uq_stock_count_lines_item").on(t.countId, t.itemId),
    index("rsl_idx_stock_count_lines_item_id").on(t.itemId),
    check("rsl_ck_stock_count_lines_counted", sql`${t.countedQty} is null or ${t.countedQty} >= 0`),
  ],
);
