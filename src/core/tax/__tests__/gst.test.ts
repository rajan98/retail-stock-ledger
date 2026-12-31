import { describe, expect, it } from "vitest";
import { AppError } from "@/core/errors";
import { D, sum } from "@/core/money";
import {
  computeDocumentTotals,
  computeLine,
  inclusiveToTaxable,
  resolveTaxMode,
  splitGst,
  taxableToInclusive,
  type LineInput,
} from "../gst";

const intra = { taxMode: "intra" } as const;
const inter = { taxMode: "inter" } as const;
const line = (qty: string, rate: string, gstRate = "18", extra: Partial<LineInput> = {}): LineInput => ({
  qty,
  rate,
  gstRate,
  ...extra,
});
const rejects = (fn: () => unknown, message?: RegExp) => {
  let caught: unknown;
  try {
    fn();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(AppError);
  expect((caught as AppError).code).toBe("VALIDATION");
  if (message) expect((caught as AppError).message).toMatch(message);
};

describe("resolveTaxMode", () => {
  it("is intra for the same or a missing party state", () => {
    expect(resolveTaxMode("36", "36")).toBe("intra");
    expect(resolveTaxMode("36", null)).toBe("intra");
    expect(resolveTaxMode("36", undefined)).toBe("intra");
    expect(resolveTaxMode("36", "  ")).toBe("intra");
    expect(resolveTaxMode("36", " 36 ")).toBe("intra");
    expect(resolveTaxMode(null, "27")).toBe("intra");
  });

  it("is inter for a different state", () => {
    expect(resolveTaxMode("36", "27")).toBe("inter");
  });
});

describe("splitGst", () => {
  it("halves intra tax, giving SGST the remainder", () => {
    expect(splitGst("18", "intra")).toEqual({ cgst: "9.00", sgst: "9.00", igst: "0.00" });
    expect(splitGst("15.25", "intra")).toEqual({ cgst: "7.63", sgst: "7.62", igst: "0.00" });
    expect(splitGst("0.01", "intra")).toEqual({ cgst: "0.01", sgst: "0.00", igst: "0.00" });
  });

  it("puts inter tax in IGST", () => {
    expect(splitGst("15.25", "inter")).toEqual({ cgst: "0.00", sgst: "0.00", igst: "15.25" });
  });

  it("rejects bad amounts", () => {
    rejects(() => splitGst("-1", "intra"));
    rejects(() => splitGst("1.005", "intra"));
  });
});

describe("price conversions", () => {
  it("converts between inclusive and taxable prices", () => {
    expect(inclusiveToTaxable("118", "18")).toBe("100.00");
    expect(inclusiveToTaxable("100", "18")).toBe("84.75");
    expect(inclusiveToTaxable("100", "18", 6)).toBe("84.745763");
    expect(inclusiveToTaxable("100", "0")).toBe("100.00");
    expect(taxableToInclusive("100", "18")).toBe("118.00");
    expect(taxableToInclusive("84.745763", "18", 6)).toBe("100.000000");
    expect(taxableToInclusive("0.25", "18")).toBe("0.30");
  });

  it("rejects bad input", () => {
    rejects(() => inclusiveToTaxable("abc", "18"), /Price/);
    rejects(() => taxableToInclusive("10", "101"), /GST/);
  });
});

describe("computeLine", () => {
  it("adds tax on an exclusive price (intra)", () => {
    expect(computeLine(line("10", "100"), intra)).toEqual({
      gross: "1000.00",
      discount: "0.00",
      billDiscount: "0.00",
      taxable: "1000.00",
      gstRate: "18.00",
      cgst: "90.00",
      sgst: "90.00",
      igst: "0.00",
      tax: "180.00",
      lineTotal: "1180.00",
    });
  });

  it("uses IGST for inter-state", () => {
    expect(computeLine(line("10", "100"), inter)).toMatchObject({
      cgst: "0.00",
      sgst: "0.00",
      igst: "180.00",
      lineTotal: "1180.00",
    });
  });

  it("back-calculates an inclusive price and keeps the price paid", () => {
    expect(computeLine(line("1", "100"), { ...intra, priceIncludesTax: true })).toMatchObject({
      gross: "100.00",
      taxable: "84.75",
      tax: "15.25",
      cgst: "7.63",
      sgst: "7.62",
      lineTotal: "100.00",
    });
    expect(computeLine(line("3", "118", "18", { priceIncludesTax: true }), intra)).toMatchObject({
      taxable: "300.00",
      tax: "54.00",
      lineTotal: "354.00",
    });
  });

  it("lets the line override the document price basis", () => {
    const options = { ...intra, priceIncludesTax: true };
    expect(computeLine(line("1", "100", "18", { priceIncludesTax: false }), options).lineTotal).toBe("118.00");
  });

  it("applies the percentage discount and the amount before tax", () => {
    expect(computeLine(line("2", "500", "18", { discountPct: "10", discountAmount: "25.50" }), intra)).toMatchObject({
      gross: "1000.00",
      discount: "125.50",
      taxable: "874.50",
      tax: "157.41",
      cgst: "78.71",
      sgst: "78.70",
      lineTotal: "1031.91",
    });
  });

  it("discounts an inclusive price before back-calculating", () => {
    const result = computeLine(line("1", "118", "18", { discountPct: "50", priceIncludesTax: true }), intra);
    expect(result).toMatchObject({ discount: "59.00", taxable: "50.00", tax: "9.00", lineTotal: "59.00" });
  });

  it("rounds HALF-UP at the line level", () => {
    expect(computeLine(line("1", "1.005", "0"), intra).gross).toBe("1.01");
    expect(computeLine(line("1", "0.25", "18"), intra)).toMatchObject({ tax: "0.05", cgst: "0.03", sgst: "0.02" });
    expect(computeLine(line("1", "10.05", "5", { discountPct: "10" }), intra)).toMatchObject({
      discount: "1.01",
      taxable: "9.04",
      tax: "0.45",
    });
  });

  it("handles 6-decimal rates and 3-decimal quantities exactly", () => {
    expect(computeLine(line("3", "33.333333", "12"), intra)).toMatchObject({
      gross: "100.00",
      tax: "12.00",
      lineTotal: "112.00",
    });
    expect(computeLine(line("2.345", "84.745763", "18"), intra).gross).toBe("198.73");
    expect(computeLine(line("1000", "0.000005", "0"), intra).gross).toBe("0.01");
  });

  it("does not use floating point", () => {
    expect(computeLine(line("0.1", "3", "0", { discountAmount: "0.20" }), intra)).toMatchObject({
      gross: "0.30",
      taxable: "0.10",
    });
  });

  it("treats every rate as 0 without back-calculating when tax is not charged", () => {
    const options = { ...intra, chargeTax: false, priceIncludesTax: true };
    expect(computeLine(line("2", "100", "28"), options)).toMatchObject({
      gstRate: "0.00",
      taxable: "200.00",
      tax: "0.00",
      cgst: "0.00",
      sgst: "0.00",
      lineTotal: "200.00",
    });
  });

  it("treats blank fields as zero, for editors", () => {
    expect(computeLine({ qty: "", rate: "", gstRate: null, discountPct: "" }, intra).lineTotal).toBe("0.00");
    expect(computeLine(line("2.", ".5", ""), intra).lineTotal).toBe("1.00");
  });

  it("rejects negative, over-precise and non-decimal input", () => {
    rejects(() => computeLine(line("-1", "10"), intra), /Quantity/);
    rejects(() => computeLine(line("1.0001", "10"), intra), /3 decimals/);
    rejects(() => computeLine(line("1", "-10"), intra), /Rate/);
    rejects(() => computeLine(line("1", "1.1234567"), intra), /6 decimals/);
    rejects(() => computeLine(line("1e3", "10"), intra));
    rejects(() => computeLine(line("abc", "10"), intra));
    rejects(() => computeLine(line("1", "10", "101"), intra), /GST/);
    rejects(() => computeLine(line("1", "10", "18", { discountPct: "100.5" }), intra));
    rejects(() => computeLine(line("1", "10", "18", { discountAmount: "0.001" }), intra));
    rejects(() => computeLine(line("1", "10", "18", { discountAmount: "10.01" }), intra), /Discount cannot be more/);
    rejects(() => computeLine(line("1", "10", "18", { discountPct: "100", discountAmount: "0.01" }), intra));
    rejects(() => computeLine({ qty: 1 as unknown as string, rate: "1" }, intra));
  });
});

describe("computeDocumentTotals", () => {
  it("sums lines, with a rate-wise GST breakup", () => {
    const totals = computeDocumentTotals({
      ...intra,
      lines: [line("2", "100", "18", { discountPct: "5" }), line("1", "50", "5"), line("1", "10", "18")],
    });
    expect(totals).toMatchObject({
      subtotal: "260.00",
      lineDiscountTotal: "10.00",
      billDiscount: "0.00",
      otherCharges: "0.00",
      taxableTotal: "250.00",
      cgstTotal: "19.25",
      sgstTotal: "19.25",
      igstTotal: "0.00",
      taxTotal: "38.50",
      roundOff: "0.00",
      grandTotal: "288.50",
    });
    expect(totals.taxSummary).toEqual([
      { gstRate: "5.00", taxable: "50.00", cgst: "1.25", sgst: "1.25", igst: "0.00", tax: "2.50" },
      { gstRate: "18.00", taxable: "200.00", cgst: "18.00", sgst: "18.00", igst: "0.00", tax: "36.00" },
    ]);
  });

  it("totals inter-state documents as IGST", () => {
    const totals = computeDocumentTotals({ ...inter, lines: [line("1", "100"), line("1", "100", "28")] });
    expect(totals).toMatchObject({ cgstTotal: "0.00", sgstTotal: "0.00", igstTotal: "46.00", grandTotal: "246.00" });
  });

  it("allocates an exclusive bill discount by taxable value before tax", () => {
    const totals = computeDocumentTotals({
      ...intra,
      lines: [line("1", "100", "18"), line("1", "200", "5"), line("1", "300", "28")],
      billDiscount: "60",
    });
    expect(totals.lines.map((l) => [l.billDiscount, l.taxable, l.tax])).toEqual([
      ["10.00", "90.00", "16.20"],
      ["20.00", "180.00", "9.00"],
      ["30.00", "270.00", "75.60"],
    ]);
    expect(totals).toMatchObject({ billDiscount: "60.00", taxableTotal: "540.00", grandTotal: "640.80" });
  });

  it("puts the bill discount remainder on the last line so shares sum exactly", () => {
    const totals = computeDocumentTotals({
      ...intra,
      lines: [line("1", "100", "0"), line("1", "100", "0"), line("1", "100", "0")],
      billDiscount: "100",
    });
    expect(totals.lines.map((l) => l.billDiscount)).toEqual(["33.33", "33.33", "33.34"]);
    expect(totals.grandTotal).toBe("200.00");
  });

  it("takes an inclusive bill discount off the price paid, in proportion to taxable value", () => {
    const totals = computeDocumentTotals({
      ...intra,
      priceIncludesTax: true,
      lines: [line("1", "118", "18"), line("1", "105", "5")],
      billDiscount: "22.30",
    });
    // Both lines lose 10% of their taxable value.
    expect(totals.lines.map((l) => [l.billDiscount, l.taxable, l.tax, l.lineTotal])).toEqual([
      ["11.80", "90.00", "16.20", "106.20"],
      ["10.50", "90.00", "4.50", "94.50"],
    ]);
    expect(totals.grandTotal).toBe("200.70");
  });

  it("allows a bill discount of the whole bill, never a negative line", () => {
    const lines = [line("1", "0.01"), line("1", "0.01"), line("1", "0.01"), line("1", "0")];
    const totals = computeDocumentTotals({ ...intra, lines, billDiscount: "0.02" });
    for (const l of totals.lines) expect(D(l.taxable).isNegative()).toBe(false);
    expect(sum(totals.lines.map((l) => l.billDiscount)).toFixed(2)).toBe("0.02");
    expect(computeDocumentTotals({ ...intra, lines, billDiscount: "0.03" }).grandTotal).toBe("0.00");
  });

  it("rejects a bill discount above the total of the lines", () => {
    const lines = [line("1", "10")];
    rejects(() => computeDocumentTotals({ ...intra, lines, billDiscount: "10.01" }), /bill discount/i);
    rejects(() => computeDocumentTotals({ ...intra, lines: [], billDiscount: "1" }));
    rejects(() => computeDocumentTotals({ ...intra, lines, billDiscount: "-1" }));
  });

  it("adds taxable and non-taxable charges, which the bill discount does not touch", () => {
    const totals = computeDocumentTotals({
      ...intra,
      lines: [line("1", "1000")],
      billDiscount: "100",
      charges: [{ amount: "50", gstRate: "18" }, { amount: "20" }, { amount: "10", gstRate: "" }],
    });
    expect(totals.charges).toEqual([
      { amount: "50.00", gstRate: "18.00", cgst: "4.50", sgst: "4.50", igst: "0.00", tax: "9.00", total: "59.00" },
      { amount: "20.00", gstRate: null, cgst: "0.00", sgst: "0.00", igst: "0.00", tax: "0.00", total: "20.00" },
      { amount: "10.00", gstRate: null, cgst: "0.00", sgst: "0.00", igst: "0.00", tax: "0.00", total: "10.00" },
    ]);
    expect(totals).toMatchObject({
      otherCharges: "80.00",
      taxableTotal: "950.00",
      cgstTotal: "85.50",
      sgstTotal: "85.50",
      grandTotal: "1151.00",
    });
    expect(totals.taxSummary).toEqual([
      { gstRate: "18.00", taxable: "950.00", cgst: "85.50", sgst: "85.50", igst: "0.00", tax: "171.00" },
    ]);
  });

  it("taxes charges as IGST between states", () => {
    const totals = computeDocumentTotals({ ...inter, lines: [], charges: [{ amount: "100", gstRate: "5" }] });
    expect(totals).toMatchObject({ igstTotal: "5.00", taxableTotal: "100.00", grandTotal: "105.00" });
  });

  it("adds no GST for composition or unregistered sales", () => {
    const totals = computeDocumentTotals({
      ...intra,
      chargeTax: false,
      priceIncludesTax: true,
      lines: [line("3", "99.99", "18"), line("1", "10", "28")],
      charges: [{ amount: "10", gstRate: "18" }],
      billDiscount: "0.97",
    });
    expect(totals).toMatchObject({
      subtotal: "309.97",
      taxTotal: "0.00",
      cgstTotal: "0.00",
      sgstTotal: "0.00",
      taxableTotal: "319.00",
      grandTotal: "319.00",
    });
    expect(totals.lines.every((l) => l.gstRate === "0.00")).toBe(true);
  });

  it.each([
    ["99.49", "-0.49", "99.00"],
    ["99.50", "0.50", "100.00"],
    ["99.51", "0.49", "100.00"],
    ["100.00", "0.00", "100.00"],
    ["0.49", "-0.49", "0.00"],
  ])("rounds %s to the nearest rupee", (rate, roundOff, grandTotal) => {
    const totals = computeDocumentTotals({ ...intra, lines: [line("1", rate, "0")], roundOff: "nearest_rupee" });
    expect(totals).toMatchObject({ roundOff, grandTotal });
  });

  it("uses the given round-off, or none", () => {
    const lines = [line("1", "100.40", "0")];
    const withRoundOff = (amount: string) => computeDocumentTotals({ ...intra, lines, roundOff: { amount } });
    expect(computeDocumentTotals({ ...intra, lines }).grandTotal).toBe("100.40");
    expect(computeDocumentTotals({ ...intra, lines, roundOff: "none" }).roundOff).toBe("0.00");
    expect(withRoundOff("-0.40")).toMatchObject({ roundOff: "-0.40", grandTotal: "100.00" });
    expect(withRoundOff("2.6").grandTotal).toBe("103.00");
    expect(withRoundOff("").grandTotal).toBe("100.40");
    expect(withRoundOff("-0").roundOff).toBe("0.00");
    rejects(() => withRoundOff("0.001"), /Round-off/);
    rejects(() => withRoundOff("--1"));
    rejects(() => withRoundOff("-101"), /negative/);
  });

  it("is zero for an empty document", () => {
    expect(computeDocumentTotals({ ...intra, lines: [], roundOff: "nearest_rupee" })).toMatchObject({
      lines: [],
      taxSummary: [],
      subtotal: "0.00",
      grandTotal: "0.00",
    });
  });

  it("names the failing line or charge", () => {
    rejects(() => computeDocumentTotals({ ...intra, lines: [line("1", "1"), line("x", "1")] }), /^Line 2: Quantity/);
    rejects(() => computeDocumentTotals({ ...intra, lines: [], charges: [{ amount: "x" }] }), /^Charge 1: Amount/);
    expect(() => computeDocumentTotals({ ...intra, lines: [line("1", "1", "200")] })).toThrow(
      expect.objectContaining({ details: { field: "gstRate", line: 0 } }),
    );
  });

  it("keeps grand total = taxable + tax + non-taxable charges + round-off", () => {
    const totals = computeDocumentTotals({
      ...intra,
      priceIncludesTax: true,
      lines: [line("2.5", "133.333333", "18"), line("7", "9.99", "12"), line("1.125", "45.45", "5")],
      billDiscount: "13.37",
      charges: [{ amount: "33.33", gstRate: "18" }, { amount: "7" }],
      roundOff: "nearest_rupee",
    });
    const reconstructed = sum([totals.taxableTotal, totals.taxTotal, "7", totals.roundOff]);
    expect(reconstructed.toFixed(2)).toBe(totals.grandTotal);
    expect(D(totals.grandTotal).isInteger()).toBe(true);
    expect(sum(totals.lines.map((l) => l.billDiscount)).toFixed(2)).toBe("13.37");
    for (const l of totals.lines) {
      expect(sum([l.cgst, l.sgst, l.igst]).toFixed(2)).toBe(l.tax);
      expect(D(l.gross).minus(l.discount).minus(l.billDiscount).toFixed(2)).toBe(l.lineTotal);
    }
  });
});
