import { D, roundMoney, type Decimal, type DecimalInput } from "./decimal";

/** en-IN grouping: last three digits, then pairs. */
function groupIndian(digits: string): string {
  if (digits.length <= 3) return digits;
  const head = digits.slice(0, -3).replace(/\B(?=(\d{2})+$)/g, ",");
  return `${head},${digits.slice(-3)}`;
}

/** Rounds HALF_UP to `maxDecimals`, keeps at least `minDecimals`, and groups the integer part. */
function formatDecimal(value: DecimalInput, minDecimals: number, maxDecimals: number, symbol = ""): string {
  const rounded = D(value).toDecimalPlaces(maxDecimals); // D() decimals round HALF_UP
  const sign = rounded.isNegative() && !rounded.isZero() ? "-" : "";
  const [integer = "0", fraction = ""] = rounded
    .abs()
    .toFixed(Math.max(minDecimals, rounded.decimalPlaces()))
    .split(".");
  return `${sign}${symbol}${groupIndian(integer)}${fraction ? `.${fraction}` : ""}`;
}

/** `₹1,25,998.00`, `-₹1,250.00`. */
export function formatMoney(value: DecimalInput): string {
  return formatDecimal(value, 2, 2, "₹");
}

/** Up to 3 decimals, trailing zeros trimmed, followed by the unit code: `2.5 KG`. */
export function formatQty(value: DecimalInput, unitCode?: string): string {
  const qty = formatDecimal(value, 0, 3);
  return unitCode ? `${qty} ${unitCode}` : qty;
}

/** Money per unit: at least 2 decimals, up to `maxDecimals` (purchase entry uses 6). */
export function formatRate(value: DecimalInput, options: { maxDecimals?: number } = {}): string {
  const maxDecimals = options.maxDecimals ?? 2;
  return formatDecimal(value, Math.min(2, maxDecimals), maxDecimals, "₹");
}

/** `18%`, `2.5%`. */
export function formatPct(value: DecimalInput): string {
  return `${formatDecimal(value, 0, 2)}%`;
}

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

// The `n` below is always a small exact integer (a paise count or a part under one crore), never an amount.
function belowHundred(n: number): string {
  if (n < 20) return ONES[n]!;
  const ones = ONES[n % 10];
  return ones ? `${TENS[Math.floor(n / 10)]}-${ones}` : TENS[Math.floor(n / 10)]!;
}

function integerWords(value: Decimal): string {
  const words: string[] = [];
  const crores = value.dividedToIntegerBy(10_000_000);
  if (!crores.isZero()) words.push(`${integerWords(crores)} Crore`);

  const rest = value.mod(10_000_000).toNumber();
  const parts: [number, string][] = [
    [Math.floor(rest / 100_000), " Lakh"],
    [Math.floor(rest / 1000) % 100, " Thousand"],
    [Math.floor(rest / 100) % 10, " Hundred"],
    [rest % 100, ""],
  ];
  for (const [n, scale] of parts) {
    if (n > 0) words.push(`${belowHundred(n)}${scale}`);
  }
  return words.join(" ");
}

/** Indian system: `Rupees One Lakh … and Fifty Paise Only`. The amount is rounded to paise first. */
export function amountInWords(value: DecimalInput): string {
  const amount = roundMoney(value);
  const absolute = amount.abs();
  const rupees = absolute.floor();
  const paise = absolute.minus(rupees).times(100).toNumber();

  const sign = amount.isNegative() && !amount.isZero() ? "Minus " : "";
  const paiseWords = paise > 0 ? ` and ${belowHundred(paise)} Paise` : "";
  return `${sign}Rupees ${integerWords(rupees) || "Zero"}${paiseWords} Only`;
}
