import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { newPaymentRow, paymentSummary, type PaymentSplitRow } from "../money-split";
import { PaymentSplitInput, type PaymentSplitInputProps } from "../payment-split-input";

afterEach(cleanup);

type Props = Omit<PaymentSplitInputProps, "value" | "onChange"> & { initial?: PaymentSplitRow[] };

function setup({ initial = [], ...props }: Props) {
  const onChange = vi.fn<(rows: PaymentSplitRow[]) => void>();
  function Harness() {
    const [rows, setRows] = useState(initial);
    return (
      <PaymentSplitInput
        {...props}
        value={rows}
        onChange={(next) => {
          onChange(next);
          setRows(next);
        }}
      />
    );
  }
  render(<Harness />);
  return { onChange };
}

const row = (n: number) => within(screen.getByRole("group", { name: `Payment ${n}` }));
const amount = (n: number) => row(n).getByLabelText<HTMLInputElement>("Amount");
const summary = () => document.querySelector("dl")!.textContent;
const type = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } });

describe("PaymentSplitInput", () => {
  test("adds and removes rows, offering an unused mode, and shows paid and due", () => {
    const { onChange } = setup({ total: "100.30", dueLabel: "Credit" });
    expect(summary()).toBe("Paid₹0.00Credit₹100.30");

    fireEvent.click(screen.getByRole("button", { name: "Add payment" }));
    expect(document.activeElement).toBe(amount(1));
    type(amount(1), "0.10");
    fireEvent.click(screen.getByRole("button", { name: "Add payment" }));
    type(amount(2), "0.20");
    type(row(2).getByLabelText("Reference"), "UTR1");
    expect(summary()).toBe("Paid₹0.30Credit₹100.00");
    expect(onChange.mock.lastCall![0]).toMatchObject([
      { mode: "cash", amount: "0.10", reference: "" },
      { mode: "upi", amount: "0.20", reference: "UTR1" },
    ]);

    fireEvent.click(screen.getByRole("button", { name: "Remove payment 1" }));
    expect(onChange.mock.lastCall![0]).toMatchObject([{ mode: "upi", amount: "0.20" }]);
    expect(document.activeElement).toBe(amount(1));
  });

  test("fills the rest of the total into a row", () => {
    setup({ total: "500", initial: [newPaymentRow("cash", "120.50"), newPaymentRow("upi")] });
    const fill = () => row(2).getByRole<HTMLButtonElement>("button", { name: "Fill remaining" });
    fireEvent.click(fill());
    expect(amount(2).value).toBe("379.50");
    expect(fill().disabled).toBe(true);
    expect(summary()).toBe("Paid₹500.00Due₹0.00");

    type(amount(2), "400");
    expect(summary()).toBe("Paid₹520.50Over the total by₹20.50");
    fireEvent.click(fill());
    expect(amount(2).value).toBe("379.50");
  });

  test("without a total only shows what is paid", () => {
    setup({ initial: [newPaymentRow("cheque", "75")] });
    expect(screen.queryByRole("button", { name: "Fill remaining" })).toBeNull();
    expect(summary()).toBe("Paid₹75.00");
  });

  test("Enter moves down and adds a row while something is due; Ctrl+Delete removes", () => {
    const { onChange } = setup({ total: "100", initial: [newPaymentRow("cash", "40")] });
    // fireEvent returns false when the key was handled.
    expect(fireEvent.keyDown(amount(1), { key: "Enter", ctrlKey: true })).toBe(true);
    expect(fireEvent.keyDown(amount(1), { key: "Enter" })).toBe(false);
    expect(document.activeElement).toBe(amount(2));
    expect(fireEvent.keyDown(amount(1), { key: "Enter" })).toBe(false);
    expect(onChange).toHaveBeenCalledTimes(1);

    type(amount(2), "60");
    expect(fireEvent.keyDown(amount(2), { key: "Enter" })).toBe(true);

    fireEvent.keyDown(amount(2), { key: "Delete", ctrlKey: true });
    expect(screen.queryByRole("group", { name: "Payment 2" })).toBeNull();
  });

  test("flags an amount that is not money and leaves it out of the sum", () => {
    const rows = [newPaymentRow("cash", "1,000"), newPaymentRow("upi", "5")];
    setup({ total: "10", initial: rows });
    expect(amount(1).getAttribute("aria-invalid")).toBe("true");
    expect(summary()).toBe("Paid₹5.00Due₹5.00");
    expect(paymentSummary("10", rows).valid).toBe(false);
  });
});
