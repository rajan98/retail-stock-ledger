// Proportional split of a bill-level amount over lines (spec 02 §4, §6). Pure and client-safe.
import { AppError } from "@/core/errors/app-error";
import { D, sum, type Decimal, type DecimalInput } from "@/core/money";

/** Rounds a non-negative value down to paise. */
const floorPaise = (value: Decimal) => value.times(100).floor().dividedBy(100);

/**
 * Splits `amount` (non-negative, at most 2 decimals) in proportion to `weights` (e.g. line values). Returns one
 * 2-decimal string per weight; the shares always sum to `amount`. Each share is rounded down and the remainder goes to
 * the last line with a weight. When `amount` is not more than the total weight, no share exceeds its line's weight
 * (any excess moves to the lines before it). With no weight at all, the last line takes the whole amount.
 */
export function allocateBillLevelAmounts(amount: DecimalInput, weights: readonly DecimalInput[]): string[] {
  const total = D(amount);
  const values = weights.map((weight) => D(weight));
  if ((total.isNegative() && !total.isZero()) || total.decimalPlaces() > 2) {
    throw new AppError("VALIDATION", "The amount to split must be a positive value with up to 2 decimals.");
  }
  if (values.some((value) => value.isNegative() && !value.isZero())) {
    throw new AppError("VALIDATION", "Line values used to split an amount cannot be negative.");
  }
  if (values.length === 0) {
    if (!total.isZero()) throw new AppError("VALIDATION", "Add a line before splitting an amount over the lines.");
    return [];
  }

  const weightTotal = sum(values);
  const lastWeighted = values.findLastIndex((value) => !value.isZero());
  if (lastWeighted < 0) {
    return values.map((_, i) => (i === values.length - 1 ? total : D(0)).toFixed(2));
  }

  const shares = values.map((value) => floorPaise(total.times(value).dividedBy(weightTotal)));
  let remainder = total.minus(sum(shares));
  if (total.lte(weightTotal)) {
    for (let i = lastWeighted; i >= 0 && !remainder.isZero(); i--) {
      const room = floorPaise(values[i]!.minus(shares[i]!));
      const add = room.lt(remainder) ? room : remainder;
      shares[i] = shares[i]!.plus(add);
      remainder = remainder.minus(add);
    }
  }
  // Anything left (amount above the total weight, or weights finer than paise) goes to the last weighted line.
  shares[lastWeighted] = shares[lastWeighted]!.plus(remainder);
  return shares.map((share) => share.toFixed(2));
}
