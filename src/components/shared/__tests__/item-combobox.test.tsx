import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/core/errors";
import type { ItemSearchResult } from "@/modules/catalog/types";
import { ItemCombobox } from "../item-combobox";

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

const item = (id: string, name: string, sellingPrice: string | null): ItemSearchResult => ({
  id,
  name,
  sku: `SKU-${id}`,
  brandName: null,
  shade: null,
  baseUnitCode: "PCS",
  gstRate: "18.00",
  mrp: null,
  sellingPrice,
  priceIncludesTax: true,
  trackStock: true,
  matchedAlias: null,
});

const ok = (items: ItemSearchResult[]): ActionResult<ItemSearchResult[]> => ({ ok: true, data: items });

const input = () => screen.getByPlaceholderText("Search items…") as HTMLInputElement;
const open = () => fireEvent.click(screen.getByRole("combobox", { expanded: false }));
const type = (value: string) => fireEvent.change(input(), { target: { value } });

describe("ItemCombobox", () => {
  it("searches once after typing stops and picks the highlighted item with the keyboard", async () => {
    const search = vi.fn().mockResolvedValue(ok([item("1", "HeatX 1 L", "1150.000000"), item("2", "HeatX 5 L", null)]));
    const onSelect = vi.fn();
    render(<ItemCombobox search={search} onSelect={onSelect} />);

    open();
    type("he");
    type("heatx");
    expect(await screen.findByText("HeatX 1 L")).toBeTruthy();
    expect(search.mock.calls).toEqual([["heatx"]]);
    expect(screen.getByText("₹1,150.00")).toBeTruthy();
    expect(screen.getByText("SKU-2")).toBeTruthy();

    fireEvent.keyDown(input(), { key: "ArrowDown" });
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: "2" }));
    await waitFor(() => expect(screen.queryByText("HeatX 1 L")).toBeNull());
  });

  it("opens with the letter typed on the closed field", async () => {
    const search = vi.fn().mockResolvedValue(ok([]));
    render(<ItemCombobox search={search} onSelect={vi.fn()} autoFocus />);
    const trigger = screen.getByRole("combobox");
    expect(document.activeElement).toBe(trigger);

    fireEvent.keyDown(trigger, { key: "p" });
    expect(input().value).toBe("p");
    expect(document.activeElement).toBe(input());
    expect(await screen.findByText("No items found.")).toBeTruthy();
    expect(search).toHaveBeenCalledWith("p");
  });

  it("ignores answers of earlier queries and never picks a stale item", async () => {
    const answers: Record<string, (result: ActionResult<ItemSearchResult[]>) => void> = {};
    const search = vi.fn(
      (query: string) => new Promise<ActionResult<ItemSearchResult[]>>((resolve) => (answers[query] = resolve)),
    );
    const onSelect = vi.fn();
    render(<ItemCombobox search={search} onSelect={onSelect} />);

    open();
    type("putty");
    await waitFor(() => expect(search).toHaveBeenCalledWith("putty"));
    type("putty 40");
    await waitFor(() => expect(search).toHaveBeenCalledWith("putty 40"));

    answers["putty 40"]!(ok([item("new", "Putty 40 KG", null)]));
    expect(await screen.findByText("Putty 40 KG")).toBeTruthy();
    answers["putty"]!(ok([item("old", "Putty 1 KG", null)]));
    await Promise.resolve();
    expect(screen.queryByText("Putty 1 KG")).toBeNull();

    // The old results stay visible while the next query loads, but Enter does not choose them.
    type("putty 5");
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(screen.getByText("Putty 40 KG")).toBeTruthy();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("shows the stock on hand when the search supplies it", async () => {
    const results = [
      { ...item("1", "Primer 4 L", null), onHand: "12.000" },
      { ...item("2", "Primer 1 L", null), onHand: "-2.000" },
      { ...item("3", "Tinting charge", null), trackStock: false, onHand: null },
    ];
    render(<ItemCombobox search={vi.fn().mockResolvedValue(ok(results))} onSelect={vi.fn()} />);
    open();
    type("primer");
    await screen.findByText("Primer 4 L");
    const rows = screen.getAllByRole("option").map((row) => row.textContent);
    expect(rows[0]).toContain("SKU-1 · 12 PCS in stock");
    expect(rows[1]).toContain("-2 PCS in stock");
    expect(rows[2]).not.toContain("in stock");
    expect(screen.getByText("-2 PCS").className).toContain("text-destructive");
  });

  it("shows the error of a failed search", async () => {
    const search = vi.fn().mockResolvedValue({ ok: false, error: { code: "FORBIDDEN", message: "Not allowed." } });
    render(<ItemCombobox search={search} onSelect={vi.fn()} />);
    open();
    type("x");
    expect((await screen.findByRole("alert")).textContent).toBe("Not allowed.");
  });
});
