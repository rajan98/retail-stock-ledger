import { describe, expect, it } from "vitest";
import { D, isZero, roundMoney, roundRate, sum } from "@/core/money";

describe("D", () => {
  it("accepts strings, decimals and safe integers", () => {
    expect(D("0.1").plus(D("0.2")).toString()).toBe("0.3");
    expect(D(D("5.5")).toString()).toBe("5.5");
    expect(D(42).toString()).toBe("42");
  });

  it.each([0.1, Number.NaN, Infinity, 2 ** 53, "abc", "", "NaN", "Infinity", null, undefined])(
    "rejects %s",
    (value) => {
      expect(() => D(value as string)).toThrow();
    },
  );
});

describe("rounding", () => {
  it.each([
    ["1.005", "1.01"],
    ["2.675", "2.68"],
    ["1.015", "1.02"],
    ["1.0049999", "1.00"],
    ["-1.005", "-1.01"],
  ])("roundMoney(%s) = %s", (input, expected) => {
    expect(roundMoney(input).toFixed(2)).toBe(expected);
  });

  it("rounds rates to 6 decimals HALF_UP", () => {
    expect(roundRate("12.3456785").toString()).toBe("12.345679");
  });
});

describe("sum and isZero", () => {
  it("adds exactly", () => {
    expect(sum(["0.1", "0.2", 3]).toString()).toBe("3.3");
    expect(sum([]).toString()).toBe("0");
  });

  it("checks the exact value", () => {
    expect(isZero("0.000")).toBe(true);
    expect(isZero("0.001")).toBe(false);
  });
});
