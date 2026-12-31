import { describe, expect, it } from "vitest";
import { D } from "@/core/money";
import { applyMovement, emptyWacState, movementValue, stockValue, type WacMovement, type WacState } from "../wac";

const inward = (qty: string, cost: string): WacMovement => ({ direction: "in", qty: D(qty), unitCost: D(cost) });
const outward = (qty: string, cost: string, reversal = false): WacMovement => ({
  direction: "out",
  qty: D(qty),
  unitCost: D(cost),
  reversal,
});
const run = (...movements: WacMovement[]) => movements.reduce(applyMovement, emptyWacState());
const text = (state: WacState) => [state.qty.toFixed(), state.avgCost.toFixed()];

describe("applyMovement", () => {
  it("averages inward stock by quantity", () => {
    expect(text(run(inward("10", "100"), inward("10", "200")))).toEqual(["20", "150"]);
    expect(text(run(inward("10", "100"), inward("30", "80")))).toEqual(["40", "85"]);
  });

  it("rounds the average to 6 decimals, half up", () => {
    expect(text(run(inward("1", "10"), inward("2", "10.000002")))).toEqual(["3", "10.000001"]);
    expect(text(run(inward("3", "1"), inward("4", "2")))).toEqual(["7", "1.571429"]);
  });

  it("keeps the average on outward movements, whatever their cost", () => {
    expect(text(run(inward("10", "100"), outward("4", "100")))).toEqual(["6", "100"]);
    expect(text(run(inward("10", "100"), outward("4", "70")))).toEqual(["6", "100"]);
  });

  it("resets the average to the inward cost when stock is zero or negative", () => {
    expect(text(run(inward("5", "100"), outward("5", "100"), inward("2", "60")))).toEqual(["2", "60"]);
    expect(text(run(inward("5", "100"), outward("8", "100"), inward("10", "60")))).toEqual(["7", "60"]);
    expect(text(run(inward("5", "100"), outward("8", "100"), inward("1", "60")))).toEqual(["-2", "60"]);
  });

  it("takes a reversed inward back out at its original cost", () => {
    const state = run(inward("10", "100"), inward("10", "200"), outward("10", "200", true));
    expect(text(state)).toEqual(["10", "100"]);
  });

  it("keeps the average when a reversal leaves no stock or would make it negative", () => {
    expect(text(run(inward("10", "100"), outward("10", "100", true)))).toEqual(["0", "100"]);
    // 2 left at 100 plus 10 at 50; taking the first 10 at 100 back out is worth more than the stock.
    const state = run(inward("10", "100"), outward("8", "100"), inward("10", "50"), outward("10", "100", true));
    expect(text(state)).toEqual(["2", "58.333333"]);
  });

  it("brings a reversed outward back at its original cost", () => {
    const state = run(inward("10", "100"), outward("10", "100"), inward("10", "130"), {
      ...inward("10", "100"),
      reversal: true,
    });
    expect(text(state)).toEqual(["20", "115"]);
  });
});

describe("values", () => {
  it("rounds movement and stock values to 2 decimals, half up", () => {
    expect(movementValue(D("3"), D("0.335")).toFixed()).toBe("1.01");
    expect(stockValue({ qty: D("7"), avgCost: D("1.571429") }).toFixed()).toBe("11");
    expect(stockValue({ qty: D("-2"), avgCost: D("60.0025") }).toFixed()).toBe("-120.01");
  });
});
