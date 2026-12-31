import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { OpenTarget } from "@/modules/parties/types";
import { AllocationGrid } from "../allocation-grid";
import { allocationSummary, positiveAllocations, type AllocationLine } from "../money-split";

afterEach(cleanup);

const targets: OpenTarget[] = [
  {
    docType: "opening_balance",
    docId: "ob",
    number: null,
    date: "2026-04-01",
    dueDate: null,
    total: "100.10",
    balanceDue: "100.10",
  },
  {
    docType: "purchase_bill",
    docId: "b1",
    number: "PB-1",
    date: "2026-05-01",
    dueDate: "2026-05-31",
    total: "500.00",
    balanceDue: "200.20",
  },
  {
    docType: "purchase_bill",
    docId: "b2",
    number: "PB-2",
    date: "2026-06-01",
    dueDate: null,
    total: "50.00",
    balanceDue: "50.00",
  },
];

function setup(amount: string, list: OpenTarget[] = targets) {
  const onChange = vi.fn<(lines: AllocationLine[]) => void>();
  function Harness() {
    const [lines, setLines] = useState<AllocationLine[]>([]);
    return (
      <AllocationGrid
        amount={amount}
        targets={list}
        value={lines}
        onChange={(next) => {
          onChange(next);
          setLines(next);
        }}
      />
    );
  }
  render(<Harness />);
  return { onChange };
}

const input = (name: string) => screen.getByLabelText<HTMLInputElement>(`Amount for ${name}`);
const opening = () => input("Opening balance of 01/04/2026");
const summary = () => document.querySelector("dl")!.textContent;
const type = (element: HTMLElement, value: string) => fireEvent.change(element, { target: { value } });
const auto = () => screen.getByRole<HTMLButtonElement>("button", { name: "Auto (oldest first)" });

describe("AllocationGrid", () => {
  test("auto-fills the oldest documents first without losing paise", () => {
    const { onChange } = setup("250.25");
    fireEvent.click(auto());
    expect(opening().value).toBe("100.10");
    expect(input("PB-1").value).toBe("150.15");
    expect(input("PB-2").value).toBe("");
    expect(onChange).toHaveBeenLastCalledWith([
      { docType: "opening_balance", docId: "ob", amount: "100.10" },
      { docType: "purchase_bill", docId: "b1", amount: "150.15" },
    ]);
    expect(summary()).toBe("Allocated₹250.25Unallocated (advance)₹0.00");

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  test("leaves what the documents do not need as an advance", () => {
    setup("400");
    fireEvent.click(auto());
    expect(summary()).toBe("Allocated₹350.30Unallocated (advance)₹49.70");
  });

  test("shows rows above the balance due and a total above the amount", () => {
    setup("60");
    type(input("PB-2"), "50.01");
    expect(input("PB-2").getAttribute("aria-invalid")).toBe("true");
    screen.getByText("More than the balance due.");

    type(input("PB-2"), "50");
    expect(screen.queryByText("More than the balance due.")).toBeNull();
    type(input("PB-1"), "20");
    expect(summary()).toBe("Allocated₹70.00Over the amount by₹10.00");
  });

  test("Enter goes to the next amount and is left to the form on the last", () => {
    setup("10");
    expect(fireEvent.keyDown(opening(), { key: "Enter" })).toBe(false);
    expect(document.activeElement).toBe(input("PB-1"));
    expect(fireEvent.keyDown(input("PB-2"), { key: "Enter" })).toBe(true);
  });

  test("cannot auto-fill without an amount, and says so when nothing is open", () => {
    setup("");
    expect(auto().disabled).toBe(true);
    cleanup();
    setup("10", []);
    screen.getByText("No open documents. The amount stays as an advance.");
    expect(summary()).toBe("Allocated₹0.00Unallocated (advance)₹10.00");
  });

  test("sends only listed targets with a positive amount", () => {
    const lines: AllocationLine[] = [
      { docType: "purchase_bill", docId: "b1", amount: "5" },
      { docType: "purchase_bill", docId: "b2", amount: "0" },
      { docType: "purchase_bill", docId: "other-party", amount: "9" },
    ];
    expect(positiveAllocations(targets, lines)).toEqual([lines[0]]);
    expect(allocationSummary("5", targets, lines).valid).toBe(true);
    expect(allocationSummary("4.99", targets, lines).valid).toBe(false);
  });
});
