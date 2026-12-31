// Weighted-average cost math (spec 02 §4). Pure: no database. Quantities are in the item's base unit.
import { D, roundMoney, roundRate, type Decimal } from "@/core/money";

export type WacState = { qty: Decimal; avgCost: Decimal };

export type WacMovement = {
  direction: "in" | "out";
  /** More than 0. */
  qty: Decimal;
  /** Cost per base unit of this movement. */
  unitCost: Decimal;
  /** The movement mirrors an earlier one (a cancelled document). */
  reversal?: boolean;
};

/**
 * Stock quantity and average after one movement.
 *
 * - Inward: the average is recomputed; with no positive stock before, it becomes the inward cost.
 * - Outward: the average does not change.
 * - Reversal of an inward (outward at the original cost): that cost is taken out of the average. The average is kept
 *   when no stock remains, or when removing the cost would make it negative (the stock was already used up at a
 *   lower average).
 */
export function applyMovement(state: WacState, movement: WacMovement): WacState {
  const { direction, qty: moved, unitCost, reversal } = movement;
  if (direction === "in") {
    const qty = state.qty.plus(moved);
    const avgCost = state.qty.gt(0)
      ? roundRate(state.qty.times(state.avgCost).plus(moved.times(unitCost)).div(qty))
      : roundRate(unitCost);
    return { qty, avgCost };
  }
  const qty = state.qty.minus(moved);
  if (!reversal || !qty.gt(0)) return { qty, avgCost: state.avgCost };
  const remaining = state.qty.times(state.avgCost).minus(moved.times(unitCost));
  return { qty, avgCost: remaining.gte(0) ? roundRate(remaining.div(qty)) : state.avgCost };
}

/** Value of one movement, 2 decimals. */
export const movementValue = (qty: Decimal, unitCost: Decimal): Decimal => roundMoney(qty.times(unitCost));

/** Value of the stock on hand, 2 decimals (negative when the quantity is). */
export const stockValue = (state: WacState): Decimal => roundMoney(state.qty.times(state.avgCost));

export const emptyWacState = (): WacState => ({ qty: D(0), avgCost: D(0) });
