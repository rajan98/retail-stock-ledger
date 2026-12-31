import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DateRangePicker, dateRangeForPreset } from "../date-range-picker";

afterEach(cleanup);

describe("dateRangeForPreset", () => {
  it.each([
    ["today", "2026-03-01", "2026-03-01"],
    ["yesterday", "2026-02-28", "2026-02-28"],
    // 1 March 2026 is a Sunday; weeks start on Monday.
    ["week", "2026-02-23", "2026-03-01"],
    ["month", "2026-03-01", "2026-03-31"],
    ["fy", "2025-04-01", "2026-03-31"],
  ] as const)("%s", (preset, from, to) => {
    expect(dateRangeForPreset(preset, "2026-03-01")).toEqual({ from, to });
  });

  it("starts the fiscal year on 1 April", () => {
    expect(dateRangeForPreset("fy", "2026-04-01")).toEqual({ from: "2026-04-01", to: "2027-03-31" });
  });
});

describe("DateRangePicker", () => {
  it("applies presets and typed dates, and clears", () => {
    const onChange = vi.fn();
    render(<DateRangePicker value={{ from: "2026-06-01", to: "2026-06-30" }} onChange={onChange} today="2026-06-15" />);
    expect(screen.getByRole("button", { name: "This month" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    expect(onChange).toHaveBeenLastCalledWith({ from: "2026-06-15", to: "2026-06-15" });
    fireEvent.change(screen.getByLabelText("From date"), { target: { value: "2026-05-01" } });
    expect(onChange).toHaveBeenLastCalledWith({ from: "2026-05-01", to: "2026-06-30" });
    fireEvent.click(screen.getByRole("button", { name: "All dates" }));
    expect(onChange).toHaveBeenLastCalledWith({ from: "", to: "" });
  });
});
