import { describe, expect, it } from "vitest";
import { AppError } from "@/core/errors";
import { D, sum } from "@/core/money";
import { allocateBillLevelAmounts } from "../allocation";

describe("allocateBillLevelAmounts", () => {
  it("splits in proportion, remainder on the last line", () => {
    expect(allocateBillLevelAmounts("100", ["1", "1", "1"])).toEqual(["33.33", "33.33", "33.34"]);
    expect(allocateBillLevelAmounts("60", ["100", "200", "300"])).toEqual(["10.00", "20.00", "30.00"]);
    expect(allocateBillLevelAmounts("10", ["3", "7", "0"])).toEqual(["3.00", "7.00", "0.00"]);
    expect(allocateBillLevelAmounts("10", ["1", "1", "1", "0"])).toEqual(["3.33", "3.33", "3.34", "0.00"]);
  });

  it("never gives a line more than its value when the amount fits", () => {
    const weights = ["10", "10", "10"];
    expect(allocateBillLevelAmounts("29.99", weights)).toEqual(["9.99", "10.00", "10.00"]);
    for (const amount of ["0.01", "0.02", "29.98", "30"]) {
      const shares = allocateBillLevelAmounts(amount, weights);
      expect(sum(shares).toFixed(2)).toBe(D(amount).toFixed(2));
      for (const share of shares) expect(D(share).gte(0) && D(share).lte(10)).toBe(true);
    }
  });

  it("can allocate more than the total value, e.g. charges", () => {
    expect(allocateBillLevelAmounts("10", ["1", "2"])).toEqual(["3.33", "6.67"]);
  });

  it("gives everything to the last line when no line has a value", () => {
    expect(allocateBillLevelAmounts("5", ["0", "0"])).toEqual(["0.00", "5.00"]);
    expect(allocateBillLevelAmounts("0", [])).toEqual([]);
  });

  it("rejects negative or sub-paise input", () => {
    expect(() => allocateBillLevelAmounts("-1", ["1"])).toThrow(AppError);
    expect(() => allocateBillLevelAmounts("1.001", ["1"])).toThrow(AppError);
    expect(() => allocateBillLevelAmounts("1", ["-1"])).toThrow(AppError);
    expect(() => allocateBillLevelAmounts("1", [])).toThrow(AppError);
  });
});
