import Decimal from "decimal.js";

export type { Decimal };

export type DecimalInput = Decimal | string | number;

// Own clone so no other library can change precision or rounding. 40 digits keeps qty × rate exact.
const RslDecimal = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

/** Creates a finite decimal. Numbers must be safe integers: pass fractions as strings. */
export function D(value: DecimalInput): Decimal {
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) {
      throw new TypeError("D() accepts only safe integer numbers; pass fractional values as strings");
    }
  } else if (typeof value !== "string" && !Decimal.isDecimal(value)) {
    throw new TypeError("D() accepts a string, Decimal or safe integer");
  }
  const result = new RslDecimal(value);
  if (!result.isFinite()) throw new TypeError("D() requires a finite value");
  return result;
}

/** Adds decimal values; an empty list is zero. */
export function sum(values: Iterable<DecimalInput>): Decimal {
  let total = D(0);
  for (const value of values) total = total.plus(D(value));
  return total;
}

/** Rounds a money amount to 2 decimals, HALF_UP. */
export function roundMoney(value: DecimalInput): Decimal {
  return D(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

/** Rounds a rate or unit cost to 6 decimals, HALF_UP. */
export function roundRate(value: DecimalInput): Decimal {
  return D(value).toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
}

/** True when the exact value is zero (no rounding applied). */
export function isZero(value: DecimalInput): boolean {
  return D(value).isZero();
}
