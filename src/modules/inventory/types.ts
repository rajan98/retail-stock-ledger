// Inventory enumerations and shared shapes (spec modules/inventory). Client-safe.
import type { EntryVisibility } from "@/core/db/columns";
import type { DocType } from "@/core/documents/types";

export const MOVEMENT_TYPES = [
  "opening",
  "purchase",
  "purchase_return",
  "sale",
  "sale_return",
  "adjustment_in",
  "adjustment_out",
  "count_in",
  "count_out",
  "transfer_in",
  "transfer_out",
] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

export const INWARD_MOVEMENTS: ReadonlySet<MovementType> = new Set([
  "opening",
  "purchase",
  "sale_return",
  "adjustment_in",
  "count_in",
  "transfer_in",
]);

export const MOVEMENT_TYPE_LABELS: Record<MovementType, string> = {
  opening: "Opening stock",
  purchase: "Purchase",
  purchase_return: "Purchase return",
  sale: "Sale",
  sale_return: "Sales return",
  adjustment_in: "Adjustment in",
  adjustment_out: "Adjustment out",
  count_in: "Count surplus",
  count_out: "Count shortage",
  transfer_in: "Transfer in",
  transfer_out: "Transfer out",
};

export const ADJUSTMENT_REASONS = [
  "damage",
  "expired",
  "theft_loss",
  "internal_use",
  "sample",
  "found",
  "correction",
  "opening",
] as const;
export type AdjustmentReason = (typeof ADJUSTMENT_REASONS)[number];

export const ADJUSTMENT_REASON_LABELS: Record<AdjustmentReason, string> = {
  damage: "Damage",
  expired: "Expired",
  theft_loss: "Theft or loss",
  internal_use: "Internal use",
  sample: "Sample",
  found: "Found",
  correction: "Correction",
  opening: "Opening stock",
};

export const LINE_DIRECTIONS = ["in", "out"] as const;
export type LineDirection = (typeof LINE_DIRECTIONS)[number];

export const COUNT_SCOPES = ["all", "category", "brand", "custom"] as const;
export type CountScope = (typeof COUNT_SCOPES)[number];

export const STOCK_STATUSES = ["ok", "low", "out", "negative"] as const;
export type StockStatus = (typeof STOCK_STATUSES)[number];

/** One stock change for `recordStockMovements`; all quantities are in the item's base unit. */
export type MovementInput = {
  itemId: string;
  movementType: MovementType;
  /** Base units, more than 0. The direction comes from the movement type. */
  qty: string;
  /**
   * Cost per base unit. Required for an inward movement of an item with no average yet. Outward movements use the
   * current average unless given (a linked purchase return).
   */
  unitCost?: string | null;
  docLineId?: string | null;
};

export type RecordStockOptions = {
  docType: DocType;
  docId: string;
  businessDate: string;
  entryVisibility: EntryVisibility;
  /** The user confirmed going below zero (negative stock policy `warn`). */
  confirmNegative?: boolean;
};

/** `details` of an `INSUFFICIENT_STOCK` error; `canConfirm` when the policy only warns. */
export type InsufficientStockDetails = {
  canConfirm: boolean;
  items: { itemId: string; name: string; available: string; requested: string }[];
};

export type StockBalance = {
  itemId: string;
  qtyOnHand: string;
  avgCost: string;
  stockValue: string;
};
