import { describe, expect, it } from "vitest";
import { amountInWords, formatMoney, formatPct, formatQty, formatRate } from "@/core/money";

describe("formatMoney", () => {
  it.each([
    ["0", "₹0.00"],
    ["999", "₹999.00"],
    ["1000", "₹1,000.00"],
    ["125998", "₹1,25,998.00"],
    ["123456789.5", "₹12,34,56,789.50"],
    ["999999999999.99", "₹9,99,99,99,99,999.99"],
    ["-1250", "-₹1,250.00"],
    ["1.005", "₹1.01"],
    ["-0.001", "₹0.00"],
  ])("formats %s as %s", (input, expected) => {
    expect(formatMoney(input)).toBe(expected);
  });
});

describe("formatQty, formatRate, formatPct", () => {
  it("trims quantity zeros and appends the unit", () => {
    expect(formatQty("2.500", "KG")).toBe("2.5 KG");
    expect(formatQty("10.000", "PCS")).toBe("10 PCS");
    expect(formatQty("1.2345")).toBe("1.235");
    expect(formatQty("125000")).toBe("1,25,000");
  });

  it("shows rates with 2 decimals, or up to maxDecimals", () => {
    expect(formatRate("12.345678")).toBe("₹12.35");
    expect(formatRate("12.345678", { maxDecimals: 6 })).toBe("₹12.345678");
    expect(formatRate("1200", { maxDecimals: 6 })).toBe("₹1,200.00");
    expect(formatRate("12.5000", { maxDecimals: 6 })).toBe("₹12.50");
  });

  it("formats percentages", () => {
    expect(formatPct("18.00")).toBe("18%");
    expect(formatPct("2.50")).toBe("2.5%");
    expect(formatPct(0)).toBe("0%");
  });
});

describe("amountInWords", () => {
  it.each([
    ["0", "Rupees Zero Only"],
    ["1", "Rupees One Only"],
    ["100000", "Rupees One Lakh Only"],
    ["125998.50", "Rupees One Lakh Twenty-Five Thousand Nine Hundred Ninety-Eight and Fifty Paise Only"],
    ["0.05", "Rupees Zero and Five Paise Only"],
    ["10000000", "Rupees One Crore Only"],
    [
      "1234567890",
      "Rupees One Hundred Twenty-Three Crore Forty-Five Lakh Sixty-Seven Thousand Eight Hundred Ninety Only",
    ],
    ["1.999", "Rupees Two Only"],
    ["-20.10", "Minus Rupees Twenty and Ten Paise Only"],
  ])("spells %s", (input, expected) => {
    expect(amountInWords(input)).toBe(expected);
  });
});
