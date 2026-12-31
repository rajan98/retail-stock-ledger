import { afterEach, describe, expect, it, vi } from "vitest";
import { fiscalYearOf, formatDate, formatDateTime, toBusinessDate, todayInStore } from "@/core/dates";

const IST = "Asia/Kolkata";

afterEach(() => {
  vi.useRealTimers();
});

describe("business date", () => {
  it("switches at IST midnight, not UTC midnight", () => {
    expect(toBusinessDate(new Date("2026-03-31T18:29:59Z"), IST)).toBe("2026-03-31");
    expect(toBusinessDate(new Date("2026-03-31T18:30:00Z"), IST)).toBe("2026-04-01");
  });

  it("uses the store time zone for today", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-31T19:00:00Z"));
    expect(todayInStore({ storeTimezone: IST })).toBe("2027-01-01");
  });
});

describe("fiscalYearOf", () => {
  it.each([
    ["2026-03-31", "2025-26"],
    ["2026-04-01", "2026-27"],
    ["2027-03-31", "2026-27"],
    ["2099-04-01", "2099-00"],
  ])("%s is in %s", (date, expected) => {
    expect(fiscalYearOf(date)).toBe(expected);
  });

  it.each(["2026-02-30", "01/04/2026", "2026-4-1", ""])("rejects %s", (date) => {
    expect(() => fiscalYearOf(date)).toThrow(RangeError);
  });
});

describe("formatting", () => {
  it("formats dates and date-times", () => {
    expect(formatDate("2026-04-05")).toBe("05/04/2026");
    expect(formatDateTime(new Date("2026-04-05T09:35:00Z"), IST)).toBe("05/04/2026, 03:05 PM");
  });
});
