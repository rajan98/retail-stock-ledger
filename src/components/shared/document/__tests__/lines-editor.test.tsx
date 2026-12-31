import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ItemSearchResult } from "@/modules/catalog/types";
import {
  DocumentLinesEditor,
  lineColumns,
  type DocumentLine,
  type ItemUnitOption,
  type LineColumn,
} from "../lines-editor";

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

type Line = DocumentLine & {
  qty: string;
  unitCost: string;
  gstRate: string;
  discountPct: string;
  mrp: string;
  direction: string;
};

const item = (id: string, name: string): ItemSearchResult => ({
  id,
  name,
  sku: `SKU-${id}`,
  brandName: null,
  shade: null,
  baseUnitCode: "PCS",
  gstRate: "18.00",
  mrp: null,
  sellingPrice: null,
  priceIncludesTax: true,
  trackStock: true,
  matchedAlias: null,
});

const ITEMS = [item("a", "Putty"), item("b", "Primer")];
const UNITS: ItemUnitOption[] = [
  { unitId: "pcs", code: "PCS", factorToBase: "1", isBase: true },
  { unitId: "box", code: "BOX", factorToBase: "12", isBase: false },
];

const createLine = (found: ItemSearchResult): Line => ({
  key: `line-${found.id}`,
  itemId: found.id,
  itemName: found.name,
  itemSku: found.sku,
  baseUnitCode: found.baseUnitCode,
  unitId: "",
  qty: "1",
  unitCost: "",
  gstRate: "18",
  discountPct: "",
  mrp: "",
  direction: "in",
});

const COLUMNS: LineColumn<Line>[] = [
  lineColumns.qty<Line>(),
  lineColumns.unit<Line>(),
  {
    id: "unitCost",
    header: "Cost",
    type: "decimal",
    format: "rate",
    field: "unitCost",
    disabled: (line) => line.direction === "out",
  },
  {
    id: "value",
    header: "Value",
    type: "computed",
    render: (line, unit) => (unit ? `${line.qty}x${unit.code}` : "?"),
  },
];

const search = async (query: string) => ({
  ok: true as const,
  data: ITEMS.filter((i) => i.name.toLowerCase().startsWith(query.toLowerCase())),
});
const loadUnits = vi.fn(async () => ({ ok: true as const, data: UNITS }));

function Editor(props: { columns?: LineColumn<Line>[]; initial?: Line[]; errors?: Record<string, string> }) {
  const [lines, setLines] = useState<Line[]>(props.initial ?? []);
  return (
    <DocumentLinesEditor
      lines={lines}
      onChange={setLines}
      columns={props.columns ?? COLUMNS}
      searchItems={search}
      createLine={createLine}
      loadUnits={loadUnits}
      errors={props.errors}
    />
  );
}

const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const searchBox = () => screen.getByText("Add item (name, SKU or brand)").closest("button")!;

async function addByKeyboard(text: string, name: string) {
  fireEvent.keyDown(searchBox(), { key: text[0] });
  const input = screen.getByPlaceholderText(/Add item/) as HTMLInputElement;
  fireEvent.change(input, { target: { value: text } });
  await screen.findByRole("option", { name: new RegExp(name) });
  fireEvent.keyDown(input, { key: "Enter" });
}

describe("DocumentLinesEditor", () => {
  it("adds lines from the search, focusing the quantity, with the base unit chosen", async () => {
    render(<Editor />);
    await addByKeyboard("put", "Putty");
    await waitFor(() => expect(document.activeElement).toBe(field("Qty, line 1")));
    expect(field("Qty, line 1").selectionStart).toBe(0);
    expect(await screen.findByText("1xPCS")).toBeTruthy();
    expect(loadUnits).toHaveBeenCalledWith("a");

    fireEvent.change(field("Qty, line 1"), { target: { value: "5" } });
    expect(screen.getByText("5xPCS")).toBeTruthy();
  });

  it("uses Enter to go down and, on the last line, back to the search for a new line", async () => {
    render(<Editor />);
    await addByKeyboard("put", "Putty");
    await waitFor(() => expect(document.activeElement).toBe(field("Qty, line 1")));
    fireEvent.keyDown(field("Qty, line 1"), { key: "Enter" });
    expect(document.activeElement).toBe(searchBox());

    await addByKeyboard("pri", "Primer");
    await waitFor(() => expect(document.activeElement).toBe(field("Qty, line 2")));

    fireEvent.keyDown(field("Qty, line 2"), { key: "ArrowUp" });
    expect(document.activeElement).toBe(field("Qty, line 1"));
    fireEvent.keyDown(field("Qty, line 1"), { key: "Enter" });
    expect(document.activeElement).toBe(field("Qty, line 2"));
    fireEvent.keyDown(field("Qty, line 2"), { key: "ArrowDown" });
    expect(document.activeElement).toBe(field("Qty, line 2"));
  });

  it("removes a line with Ctrl+Delete or its button, and skips cells that do not apply", async () => {
    const out = { ...createLine(ITEMS[1]!), direction: "out", unitCost: "9" };
    const third = { ...createLine(ITEMS[0]!), key: "third" };
    render(<Editor initial={[createLine(ITEMS[0]!), out, third]} />);

    expect(field("Cost, line 2").disabled).toBe(true);
    expect(field("Cost, line 2").value).toBe("");
    field("Cost, line 1").focus();
    fireEvent.keyDown(field("Cost, line 1"), { key: "Enter" });
    expect(document.activeElement).toBe(field("Cost, line 3"));

    fireEvent.keyDown(field("Qty, line 1"), { key: "Delete", ctrlKey: true });
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    await waitFor(() => expect(document.activeElement).toBe(field("Qty, line 1")));
    expect(screen.getByText("Primer")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Remove line 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove line 1" }));
    expect(screen.queryByRole("list", { name: "Lines" })).toBeNull();
  });

  it("supports the tax columns of purchase and sale documents, with field errors", () => {
    render(
      <Editor
        columns={[lineColumns.qty(), lineColumns.discountPct(), lineColumns.gstRate(), lineColumns.mrp()]}
        initial={[createLine(ITEMS[0]!)]}
        errors={{ "lines.0.gstRate": "Too high" }}
      />,
    );
    expect(field("GST %, line 1").value).toBe("18");
    expect(field("GST %, line 1").getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("Too high")).toBeTruthy();
    expect(field("Disc %, line 1")).toBeTruthy();
    expect(field("MRP, line 1")).toBeTruthy();
  });
});
