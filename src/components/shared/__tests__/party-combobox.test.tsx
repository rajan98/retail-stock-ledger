import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/core/errors";
import type { CustomerOption, SupplierOption } from "@/modules/parties/types";
import { CustomerCombobox, SupplierCombobox } from "../party-combobox";

beforeAll(() => {
  // cmdk needs these; jsdom has neither.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  Element.prototype.scrollIntoView = () => {};
});
afterEach(cleanup);

const customer = (id: string, name: string, extra: Partial<CustomerOption> = {}): CustomerOption => ({
  id,
  name,
  phone: null,
  stateCode: null,
  isWalkIn: false,
  creditEnabled: false,
  ...extra,
});

const ok = <T,>(data: T): ActionResult<T> => ({ ok: true, data });

const open = () => fireEvent.click(screen.getByRole("combobox", { expanded: false }));
const input = (noun: string) => screen.getByPlaceholderText(`Search ${noun}…`) as HTMLInputElement;
const rows = () => screen.getAllByRole("option").map((row) => row.textContent);

describe("CustomerCombobox", () => {
  it("picks a searched customer with the keyboard and shows walk-in and credit", async () => {
    const search = vi
      .fn()
      .mockResolvedValue(
        ok([
          customer("1", "Walk-in Customer", { isWalkIn: true }),
          customer("2", "Ravi Painter", { phone: "9876543210", creditEnabled: true }),
        ]),
      );
    const onSelect = vi.fn();
    render(<CustomerCombobox search={search} onSelect={onSelect} />);

    open();
    fireEvent.change(input("customers"), { target: { value: "r" } });
    await screen.findByText("Ravi Painter");
    expect(rows()).toEqual(["Walk-in CustomerWalk-in", "Ravi Painter9876543210Credit"]);

    fireEvent.keyDown(input("customers"), { key: "ArrowDown" });
    fireEvent.keyDown(input("customers"), { key: "Enter" });
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: "2" }));
  });

  it("shows the chosen customer on the closed field", () => {
    render(<CustomerCombobox search={vi.fn()} onSelect={vi.fn()} value={customer("1", "Ravi Painter")} />);
    expect(screen.getByRole("combobox").textContent).toBe("Ravi Painter");
  });

  it("quick-adds from the typed name with the keyboard without submitting the outer form", async () => {
    const created = customer("9", "Meena", { phone: "9000000000" });
    const create = vi.fn().mockResolvedValue(ok(created));
    const onSelect = vi.fn();
    const outerSubmit = vi.fn();
    render(
      <form onSubmit={outerSubmit}>
        <CustomerCombobox search={vi.fn().mockResolvedValue(ok([]))} onSelect={onSelect} create={create} />
      </form>,
    );

    open();
    fireEvent.change(input("customers"), { target: { value: "Meena" } });
    await screen.findByText("No customers found.");
    fireEvent.keyDown(input("customers"), { key: "Enter" });

    const dialog = await screen.findByRole("dialog");
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Meena");
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "9000000000" } });
    fireEvent.submit(dialog.querySelector("form")!);

    await waitFor(() => expect(onSelect).toHaveBeenCalledWith(created));
    expect(create).toHaveBeenCalledWith({ name: "Meena", phone: "9000000000" });
    expect(outerSubmit).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("starts a quick-add from a typed number as the phone and shows the server error", async () => {
    const create = vi.fn().mockResolvedValue({
      ok: false,
      error: { code: "CONFLICT", message: "A customer with this phone number already exists." },
    });
    render(<CustomerCombobox search={vi.fn().mockResolvedValue(ok([]))} onSelect={vi.fn()} create={create} />);
    open();
    fireEvent.change(input("customers"), { target: { value: "98765 43210" } });
    await screen.findByText("No customers found.");
    fireEvent.click(screen.getByText('Add "98765 43210"'));
    await screen.findByRole("heading", { name: "New customer" });
    expect((screen.getByLabelText("Phone") as HTMLInputElement).value).toBe("98765 43210");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Ravi" } });
    fireEvent.submit(screen.getByRole("dialog").querySelector("form")!);
    expect((await screen.findByRole("alert")).textContent).toContain("already exists");
  });
});

describe("SupplierCombobox", () => {
  it("searches suppliers and offers no quick-add without a create action", async () => {
    const supplier: SupplierOption = { id: "s1", name: "Asian Paints", phone: null, stateCode: "27" };
    const search = vi.fn().mockResolvedValue(ok([supplier]));
    const onSelect = vi.fn();
    render(<SupplierCombobox search={search} onSelect={onSelect} />);
    open();
    fireEvent.change(input("suppliers"), { target: { value: "asian" } });
    await screen.findByText("Asian Paints");
    expect(rows()).toEqual(["Asian Paints"]);
    fireEvent.keyDown(input("suppliers"), { key: "Enter" });
    expect(onSelect).toHaveBeenCalledWith(supplier);
    expect(search).toHaveBeenCalledWith("asian");
  });

  it("offers adding a new supplier before anything is typed", () => {
    render(<SupplierCombobox search={vi.fn()} onSelect={vi.fn()} create={vi.fn()} />);
    open();
    expect(rows()).toEqual(["Add new supplier"]);
  });
});
