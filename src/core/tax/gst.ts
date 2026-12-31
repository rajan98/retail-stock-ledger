// The only GST and document-total calculator (spec 02 §6). Pure and isomorphic: services and the browser use it.
// Inputs are decimal strings (blank = 0); outputs are fixed 2-decimal strings. Invalid input throws `VALIDATION`.
import { AppError } from "@/core/errors/app-error";
import {
  D,
  decimalString,
  MONEY_INPUT,
  PCT_INPUT,
  QTY_INPUT,
  RATE_INPUT,
  roundMoney,
  sum,
  type Decimal,
} from "@/core/money";
import { allocateBillLevelAmounts } from "./allocation";

/** `intra`: CGST + SGST. `inter`: IGST. */
export const TAX_MODES = ["intra", "inter"] as const;
export type TaxMode = (typeof TAX_MODES)[number];

export type GstSplit = { cgst: string; sgst: string; igst: string };

export type TaxOptions = {
  taxMode: TaxMode;
  /** `false` for composition and unregistered sales: every rate is 0 and no price is back-calculated. Default true. */
  chargeTax?: boolean;
  /** Whether rates include GST, unless the line says otherwise. Default false. */
  priceIncludesTax?: boolean;
};

export type LineInput = {
  /** Up to 3 decimals. */
  qty: string;
  /** Price per unit, up to 6 decimals. */
  rate: string;
  /** 0 to 100, up to 2 decimals. Applied to qty × rate. */
  discountPct?: string | null;
  /** Amount, added to the percentage discount; in the same price basis as `rate`. */
  discountAmount?: string | null;
  /** 0 to 100, up to 2 decimals. */
  gstRate?: string | null;
  priceIncludesTax?: boolean;
};

export type LineResult = {
  /** qty × rate, in the price basis of the line. */
  gross: string;
  /** Line discount (percentage + amount), in the price basis. */
  discount: string;
  /** Share of the bill discount, in the price basis. */
  billDiscount: string;
  taxable: string;
  /** Rate actually applied (`0.00` when tax is not charged). */
  gstRate: string;
  cgst: string;
  sgst: string;
  igst: string;
  tax: string;
  /** taxable + tax. */
  lineTotal: string;
};

/** Freight, loading and other charges. The amount is before GST. */
export type ChargeInput = {
  amount: string;
  /** GST rate of a taxable charge; null or blank for a non-taxable charge. */
  gstRate?: string | null;
};

export type ChargeResult = {
  amount: string;
  /** Rate applied, or null for a non-taxable charge. */
  gstRate: string | null;
  cgst: string;
  sgst: string;
  igst: string;
  tax: string;
  total: string;
};

/** `sales.round_off` values, or the signed amount printed on a supplier bill (`{ amount: "-0.40" }`). */
export type RoundOffInput = "nearest_rupee" | "none" | { amount: string };

export type DocumentInput = TaxOptions & {
  lines: readonly LineInput[];
  /**
   * Bill-level discount amount, in the price basis of the lines. Allocated to the lines in proportion to their value
   * after line discounts, before tax.
   */
  billDiscount?: string | null;
  charges?: readonly ChargeInput[];
  /** Default `none`. */
  roundOff?: RoundOffInput;
};

/** Rate-wise GST breakup of the lines and taxable charges. */
export type TaxSummaryRow = {
  gstRate: string;
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  tax: string;
};

export type DocumentTotals = {
  lines: LineResult[];
  charges: ChargeResult[];
  /** Σ line gross (before any discount), in the price basis of each line. */
  subtotal: string;
  lineDiscountTotal: string;
  billDiscount: string;
  /** Σ charge amounts before GST, taxable or not. */
  otherCharges: string;
  /** Σ line taxable values plus taxable charges. */
  taxableTotal: string;
  cgstTotal: string;
  sgstTotal: string;
  igstTotal: string;
  taxTotal: string;
  roundOff: string;
  grandTotal: string;
  /** Sorted by rate. */
  taxSummary: TaxSummaryRow[];
};

const RULES = {
  qty: decimalString(QTY_INPUT),
  rate: decimalString(RATE_INPUT),
  pct: decimalString(PCT_INPUT),
  money: decimalString(MONEY_INPUT),
};

type Where = { field: string; line?: number; charge?: number };

function invalid(message: string, where: Where): AppError {
  const prefix =
    where.line !== undefined
      ? `Line ${where.line + 1}: `
      : where.charge !== undefined
        ? `Charge ${where.charge + 1}: `
        : "";
  return new AppError("VALIDATION", `${prefix}${message}`, { details: where });
}

const isBlank = (value: unknown) =>
  value === null || value === undefined || (typeof value === "string" && !value.trim());

/** Parses a non-negative decimal string; blank is zero. */
function read(value: string | null | undefined, rule: keyof typeof RULES, label: string, where: Where): Decimal {
  if (isBlank(value)) return D(0);
  const parsed = RULES[rule].safeParse(value);
  if (!parsed.success) throw invalid(`${label}: ${parsed.error.issues[0]!.message}`, where);
  return D(parsed.data);
}

type Split = { cgst: Decimal; sgst: Decimal; igst: Decimal };

function split(tax: Decimal, taxMode: TaxMode): Split {
  if (taxMode === "inter") return { cgst: D(0), sgst: D(0), igst: tax };
  const cgst = roundMoney(tax.dividedBy(2));
  return { cgst, sgst: tax.minus(cgst), igst: D(0) };
}

type ParsedLine = {
  gross: Decimal;
  discount: Decimal;
  /** gross − discount, in the price basis. */
  net: Decimal;
  rate: Decimal;
  inclusive: boolean;
};

function parseLine(line: LineInput, options: TaxOptions, index?: number): ParsedLine {
  const at = (field: string): Where => ({ field, line: index });
  const qty = read(line.qty, "qty", "Quantity", at("qty"));
  const rate = read(line.rate, "rate", "Rate", at("rate"));
  const discountPct = read(line.discountPct, "pct", "Discount %", at("discountPct"));
  const discountAmount = read(line.discountAmount, "money", "Discount", at("discountAmount"));
  const gstRate = read(line.gstRate, "pct", "GST %", at("gstRate"));

  const gross = roundMoney(qty.times(rate));
  const discount = roundMoney(gross.times(discountPct).dividedBy(100)).plus(discountAmount);
  if (discount.gt(gross)) throw invalid("Discount cannot be more than the line amount.", at("discountAmount"));
  return {
    gross,
    discount,
    net: gross.minus(discount),
    rate: options.chargeTax === false ? D(0) : gstRate,
    inclusive: line.priceIncludesTax ?? options.priceIncludesTax ?? false,
  };
}

function taxLine(line: ParsedLine, billDiscount: Decimal, taxMode: TaxMode): LineResult {
  const net = line.net.minus(billDiscount);
  // Inclusive prices: the tax is what remains of the price, so the line total is exactly the price paid.
  const taxable = line.inclusive ? roundMoney(net.dividedBy(line.rate.dividedBy(100).plus(1))) : net;
  const tax = line.inclusive ? net.minus(taxable) : roundMoney(net.times(line.rate).dividedBy(100));
  const { cgst, sgst, igst } = split(tax, taxMode);
  return {
    gross: line.gross.toFixed(2),
    discount: line.discount.toFixed(2),
    billDiscount: billDiscount.toFixed(2),
    taxable: taxable.toFixed(2),
    gstRate: line.rate.toFixed(2),
    cgst: cgst.toFixed(2),
    sgst: sgst.toFixed(2),
    igst: igst.toFixed(2),
    tax: tax.toFixed(2),
    lineTotal: taxable.plus(tax).toFixed(2),
  };
}

function computeCharge(charge: ChargeInput, options: TaxOptions, index: number): ChargeResult {
  const at = (field: string): Where => ({ field, charge: index });
  const amount = read(charge.amount, "money", "Amount", at("amount"));
  const rate = isBlank(charge.gstRate) ? null : read(charge.gstRate, "pct", "GST %", at("gstRate"));
  const applied = rate === null || options.chargeTax === false ? D(0) : rate;
  const tax = roundMoney(amount.times(applied).dividedBy(100));
  const { cgst, sgst, igst } = split(tax, options.taxMode);
  return {
    amount: amount.toFixed(2),
    gstRate: rate === null ? null : applied.toFixed(2),
    cgst: cgst.toFixed(2),
    sgst: sgst.toFixed(2),
    igst: igst.toFixed(2),
    tax: tax.toFixed(2),
    total: amount.plus(tax).toFixed(2),
  };
}

function roundOffFor(input: RoundOffInput, total: Decimal): Decimal {
  if (input === "none") return D(0);
  if (input === "nearest_rupee") return total.toDecimalPlaces(0).minus(total); // D() decimals round HALF_UP
  const text = input.amount?.trim() ?? "";
  const negative = text.startsWith("-");
  const value = read(negative ? text.slice(1) : text, "money", "Round-off", { field: "roundOff" });
  return negative ? value.negated() : value;
}

function summarize(rows: readonly (GstSplit & { gstRate: string; taxable: string; tax: string })[]): TaxSummaryRow[] {
  const byRate = new Map<string, (typeof rows)[number][]>();
  for (const row of rows) byRate.set(row.gstRate, [...(byRate.get(row.gstRate) ?? []), row]);
  return [...byRate.entries()]
    .sort(([a], [b]) => D(a).comparedTo(D(b)))
    .map(([gstRate, group]) => ({
      gstRate,
      taxable: sum(group.map((r) => r.taxable)).toFixed(2),
      cgst: sum(group.map((r) => r.cgst)).toFixed(2),
      sgst: sum(group.map((r) => r.sgst)).toFixed(2),
      igst: sum(group.map((r) => r.igst)).toFixed(2),
      tax: sum(group.map((r) => r.tax)).toFixed(2),
    }));
}

/** `inter` only when both states are known and differ; a party without a state is local. */
export function resolveTaxMode(storeStateCode?: string | null, partyStateCode?: string | null): TaxMode {
  const store = storeStateCode?.trim();
  const party = partyStateCode?.trim();
  return store && party && store !== party ? "inter" : "intra";
}

/** Splits a tax amount: CGST = half rounded and SGST = the rest, or all IGST. */
export function splitGst(tax: string, taxMode: TaxMode): GstSplit {
  const { cgst, sgst, igst } = split(read(tax, "money", "Tax", { field: "tax" }), taxMode);
  return { cgst: cgst.toFixed(2), sgst: sgst.toFixed(2), igst: igst.toFixed(2) };
}

function convertPrice(amount: string, gstRate: string, places: 2 | 6, toTaxable: boolean): string {
  const value = read(amount, "rate", "Price", { field: "amount" });
  const factor = read(gstRate, "pct", "GST %", { field: "gstRate" }).dividedBy(100).plus(1);
  return (toTaxable ? value.dividedBy(factor) : value.times(factor)).toDecimalPlaces(places).toFixed(places);
}

/** Price without GST of a price that includes it (use `places = 6` for unit rates). */
export function inclusiveToTaxable(amount: string, gstRate: string, places: 2 | 6 = 2): string {
  return convertPrice(amount, gstRate, places, true);
}

/** Price with GST of a price that excludes it (use `places = 6` for unit rates). */
export function taxableToInclusive(amount: string, gstRate: string, places: 2 | 6 = 2): string {
  return convertPrice(amount, gstRate, places, false);
}

/** One line on its own (no bill discount), e.g. for the computed cells of a line grid. */
export function computeLine(line: LineInput, options: TaxOptions): LineResult {
  return taxLine(parseLine(line, options), D(0), options.taxMode);
}

/** Lines, charges, bill discount and round-off of one document. */
export function computeDocumentTotals(input: DocumentInput): DocumentTotals {
  const parsed = input.lines.map((line, i) => parseLine(line, input, i));
  const billDiscount = read(input.billDiscount, "money", "Bill discount", { field: "billDiscount" });
  if (billDiscount.gt(sum(parsed.map((line) => line.net)))) {
    throw invalid("The bill discount cannot be more than the total of the lines.", { field: "billDiscount" });
  }
  const shares = billDiscount.isZero()
    ? parsed.map(() => "0")
    : allocateBillLevelAmounts(
        billDiscount,
        parsed.map((line) => line.net),
      );

  const lines = parsed.map((line, i) => taxLine(line, D(shares[i]!), input.taxMode));
  const charges = (input.charges ?? []).map((charge, i) => computeCharge(charge, input, i));
  const taxed = [
    ...lines,
    ...charges.flatMap((c) => (c.gstRate === null ? [] : [{ ...c, gstRate: c.gstRate, taxable: c.amount }])),
  ];

  const beforeRoundOff = sum([...lines.map((l) => l.lineTotal), ...charges.map((c) => c.total)]);
  const roundOff = roundOffFor(input.roundOff ?? "none", beforeRoundOff);
  const grandTotal = beforeRoundOff.plus(roundOff);
  if (grandTotal.isNegative() && !grandTotal.isZero()) {
    throw invalid("The total cannot be negative. Check the round-off.", { field: "roundOff" });
  }

  return {
    lines,
    charges,
    subtotal: sum(lines.map((l) => l.gross)).toFixed(2),
    lineDiscountTotal: sum(lines.map((l) => l.discount)).toFixed(2),
    billDiscount: billDiscount.toFixed(2),
    otherCharges: sum(charges.map((c) => c.amount)).toFixed(2),
    taxableTotal: sum(taxed.map((r) => r.taxable)).toFixed(2),
    cgstTotal: sum(taxed.map((r) => r.cgst)).toFixed(2),
    sgstTotal: sum(taxed.map((r) => r.sgst)).toFixed(2),
    igstTotal: sum(taxed.map((r) => r.igst)).toFixed(2),
    taxTotal: sum(taxed.map((r) => r.tax)).toFixed(2),
    roundOff: roundOff.toFixed(2),
    grandTotal: grandTotal.toFixed(2),
    taxSummary: summarize(taxed),
  };
}
