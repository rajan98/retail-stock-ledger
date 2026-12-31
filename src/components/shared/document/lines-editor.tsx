"use client";

// The one line grid of every document, configured by a column set. Keyboard: Enter goes to the next line (on the last
// line, to the item search to add one), Up/Down move between lines, Ctrl+Delete removes the line. Phones get one card
// per line from the same markup.
import { Trash2Icon } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type Dispatch,
  type KeyboardEvent,
  type ReactNode,
  type SetStateAction,
} from "react";
import { toast } from "sonner";
import { MoneyInput, PercentInput, QtyInput, RateInput } from "@/components/shared/form/decimal-inputs";
import { OptionSelect } from "@/components/shared/form/option-select";
import { ItemCombobox, type ItemComboboxProps } from "@/components/shared/item-combobox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ActionResult } from "@/core/errors";
import { formatQty } from "@/core/money";
import type { ItemSearchResult } from "@/modules/catalog/types";

/** A unit a line can be entered in: the item's base unit or one of its conversions. */
export type ItemUnitOption = { unitId: string; code: string; factorToBase: string; isBase: boolean };

/** What every line has; document types add their own string fields. */
export type DocumentLine = {
  /** Client row id, stable while editing. */
  key: string;
  itemId: string;
  itemName: string;
  itemSku: string;
  baseUnitCode: string;
  /** Empty until the units are loaded; then the base unit unless chosen. */
  unitId: string;
};

type DecimalFormat = "qty" | "rate" | "money" | "pct";

export type LineColumn<L extends DocumentLine> = {
  /** Unique in the set. */
  id: string;
  header: string;
  /** CSS grid track on desktop; default `minmax(6rem,1fr)`. */
  width?: string;
} & (
  | { type: "decimal"; field: keyof L & string; format: DecimalFormat; disabled?: (line: L) => boolean }
  | { type: "text"; field: keyof L & string; maxLength?: number; disabled?: (line: L) => boolean }
  | {
      type: "select";
      field: keyof L & string;
      options: { value: string; label: string }[];
      disabled?: (line: L) => boolean;
    }
  | { type: "unit" }
  | { type: "computed"; render: (line: L, unit: ItemUnitOption | undefined, index: number) => ReactNode }
);

const decimal = <L extends DocumentLine>(
  id: string,
  header: string,
  format: DecimalFormat,
  field = id,
): LineColumn<L> => ({ id, header, type: "decimal", format, field: field as keyof L & string });

/** The standard columns. A line type needs a string field named after each decimal or text column it uses. */
export const lineColumns = {
  qty: <L extends DocumentLine>() => decimal<L>("qty", "Qty", "qty"),
  unit: <L extends DocumentLine>(): LineColumn<L> => ({ id: "unit", header: "Unit", type: "unit" }),
  rate: <L extends DocumentLine>(header = "Rate") => decimal<L>("rate", header, "rate"),
  unitCost: <L extends DocumentLine>(header = "Cost per base unit") => decimal<L>("unitCost", header, "rate"),
  discountPct: <L extends DocumentLine>() => decimal<L>("discountPct", "Disc %", "pct"),
  discountAmount: <L extends DocumentLine>() => decimal<L>("discountAmount", "Discount", "money"),
  gstRate: <L extends DocumentLine>() => decimal<L>("gstRate", "GST %", "pct"),
  mrp: <L extends DocumentLine>() => decimal<L>("mrp", "MRP", "money"),
  notes: <L extends DocumentLine>(): LineColumn<L> => ({
    id: "notes",
    header: "Notes",
    type: "text",
    field: "notes" as keyof L & string,
    maxLength: 200,
    width: "minmax(8rem,1.5fr)",
  }),
};

const DECIMAL_INPUTS = { qty: QtyInput, rate: RateInput, money: MoneyInput, pct: PercentInput };

const unitLabel = (option: ItemUnitOption, baseUnitCode: string) =>
  option.isBase ? option.code : `${option.code} (${formatQty(option.factorToBase)} ${baseUnitCode})`;

export type DocumentLinesEditorProps<L extends DocumentLine> = {
  lines: L[];
  /** A state setter: updates may arrive after async unit loading. */
  onChange: Dispatch<SetStateAction<L[]>>;
  columns: LineColumn<L>[];
  searchItems: ItemComboboxProps["search"];
  /** A blank line for a chosen item. */
  createLine: (item: ItemSearchResult) => L;
  /** Units of one item; needed for a `unit` column. */
  loadUnits?: (itemId: string) => Promise<ActionResult<ItemUnitOption[]>>;
  /** Units already known, e.g. of a saved draft, keyed by item id. */
  initialUnits?: Record<string, ItemUnitOption[]>;
  /** Keyed like Zod paths, e.g. `lines.0.qty`. */
  errors?: Partial<Record<string, string>>;
  disabled?: boolean;
  maxLines?: number;
  itemPlaceholder?: string;
};

export function DocumentLinesEditor<L extends DocumentLine>({
  lines,
  onChange,
  columns,
  searchItems,
  createLine,
  loadUnits,
  initialUnits,
  errors = {},
  disabled,
  maxLines = 500,
  itemPlaceholder = "Add item (name, SKU or brand)",
}: DocumentLinesEditorProps<L>) {
  const [units, setUnits] = useState<Record<string, ItemUnitOption[]>>(initialUnits ?? {});
  const containerRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  /** `data-cell` to focus once it is rendered. */
  const pendingFocus = useRef<string | null>(null);

  const cellOf = (key: string, columnId: string) =>
    containerRef.current?.querySelector<HTMLInputElement>(`[data-cell="${key}:${columnId}"]`);

  const focusSearch = () => searchRef.current?.querySelector<HTMLElement>('[role="combobox"]')?.focus();

  useEffect(() => {
    const target = pendingFocus.current;
    if (!target) return;
    const element = containerRef.current?.querySelector<HTMLInputElement>(`[data-cell="${target}"]`);
    if (!element) return;
    pendingFocus.current = null;
    element.focus();
    element.select();
  }, [lines]);

  const update = (key: string, field: string, value: string) =>
    onChange((current) => current.map((line) => (line.key === key ? { ...line, [field]: value } : line)));

  const withBaseUnit = (line: L, options: ItemUnitOption[]): L =>
    line.unitId ? line : { ...line, unitId: options.find((u) => u.isBase)?.unitId ?? "" };

  const add = async (item: ItemSearchResult) => {
    if (lines.length >= maxLines) {
      toast.error(`A document can have at most ${maxLines} lines.`);
      return;
    }
    const known = units[item.id];
    const blank = createLine(item);
    const line = known ? withBaseUnit(blank, known) : blank;
    const first = columns.find((c) => c.id === "qty") ?? columns.find((c) => c.type === "decimal" || c.type === "text");
    pendingFocus.current = first ? `${line.key}:${first.id}` : null;
    onChange((current) => [...current, line]);
    if (known || !loadUnits) return;
    const result = await loadUnits(item.id).catch(() => null);
    if (!result?.ok) {
      toast.error(result?.error.message ?? "Could not load the units. Remove the line and add it again.");
      return;
    }
    setUnits((current) => ({ ...current, [item.id]: result.data }));
    onChange((current) => current.map((l) => (l.itemId === item.id ? withBaseUnit(l, result.data) : l)));
  };

  const remove = (index: number, columnId?: string) => {
    const key = lines[index]!.key;
    const next = lines[index + 1] ?? lines[index - 1];
    if (next && columnId) pendingFocus.current = `${next.key}:${columnId}`;
    else focusSearch();
    onChange((current) => current.filter((line) => line.key !== key));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>, index: number, columnId: string) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Delete" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      remove(index, columnId);
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const step = event.key === "Enter" || event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    // Skips lines where this cell does not apply.
    for (let i = index + step; lines[i]; i += step) {
      const element = cellOf(lines[i]!.key, columnId);
      if (!element || element.disabled) continue;
      element.focus();
      element.select();
      return;
    }
    if (event.key === "Enter") focusSearch();
  };

  const template = ["minmax(12rem,2fr)", ...columns.map((c) => c.width ?? "minmax(6rem,1fr)"), "2.25rem"].join(" ");
  const gridStyle = { "--line-cols": template } as CSSProperties;

  const cell = (line: L, index: number, column: LineColumn<L>) => {
    const inputId = `line-${line.key}-${column.id}`;
    if (column.type === "computed") {
      return (
        <div className="flex justify-between gap-2 text-sm md:justify-end md:py-2">
          <span className="text-muted-foreground md:sr-only">{column.header}</span>
          <span className="text-right tabular-nums">
            {column.render(
              line,
              units[line.itemId]?.find((u) => u.unitId === line.unitId),
              index,
            )}
          </span>
        </div>
      );
    }
    const field = column.type === "unit" ? "unitId" : column.field;
    const error = errors[`lines.${index}.${field}`];
    const label = (
      <label htmlFor={inputId} className="text-xs text-muted-foreground md:sr-only">
        {column.header}
        <span className="sr-only">, line {index + 1}</span>
      </label>
    );
    const value = String(line[field as keyof L] ?? "");
    let control: ReactNode;
    if (column.type === "unit") {
      const options = units[line.itemId];
      control = options ? (
        <OptionSelect
          id={inputId}
          value={line.unitId}
          onChange={(next) => update(line.key, "unitId", next)}
          options={options.map((o) => ({ value: o.unitId, label: unitLabel(o, line.baseUnitCode) }))}
          placeholder="Unit"
          disabled={disabled}
          invalid={Boolean(error)}
        />
      ) : (
        <p id={inputId} className="py-2 text-sm">
          {line.baseUnitCode}
        </p>
      );
    } else if (column.type === "select") {
      control = (
        <OptionSelect
          id={inputId}
          value={value}
          onChange={(next) => update(line.key, field, next)}
          options={column.options}
          disabled={disabled || column.disabled?.(line)}
          invalid={Boolean(error)}
        />
      );
    } else {
      const Control = column.type === "decimal" ? DECIMAL_INPUTS[column.format] : Input;
      // A cell that does not apply to this line shows nothing.
      const off = column.disabled?.(line) ?? false;
      control = (
        <Control
          id={inputId}
          data-cell={`${line.key}:${column.id}`}
          className={column.type === "decimal" ? "text-right" : undefined}
          maxLength={column.type === "text" ? column.maxLength : undefined}
          value={off ? "" : value}
          disabled={disabled || off}
          aria-invalid={Boolean(error)}
          onChange={(event) => update(line.key, field, event.target.value)}
          onKeyDown={(event) => onKeyDown(event, index, column.id)}
        />
      );
    }
    return (
      <div className="flex min-w-0 flex-col gap-1">
        {label}
        {control}
        {error ? <p className="text-xs text-destructive">{error}</p> : null}
      </div>
    );
  };

  return (
    <div ref={containerRef} className="flex flex-col gap-2">
      {lines.length > 0 ? (
        <div className="md:overflow-x-auto md:rounded-lg md:border" style={gridStyle}>
          <div
            aria-hidden
            className="hidden gap-2 border-b bg-muted/40 p-2 text-sm font-medium md:grid md:grid-cols-(--line-cols)"
          >
            <span>Item</span>
            {columns.map((column) => (
              <span
                key={column.id}
                className={column.type === "decimal" || column.type === "computed" ? "text-right" : undefined}
              >
                {column.header}
              </span>
            ))}
            <span />
          </div>
          <ul aria-label="Lines" className="flex flex-col gap-2 md:gap-0">
            {lines.map((line, index) => {
              const itemError = errors[`lines.${index}.itemId`];
              return (
                <li
                  key={line.key}
                  className="grid grid-cols-2 gap-2 rounded-lg border p-3 md:grid-cols-(--line-cols) md:items-start md:rounded-none md:border-0 md:border-b md:p-2 md:last:border-b-0"
                >
                  <div className="col-span-2 min-w-0 md:col-span-1 md:py-1">
                    <p className="text-sm font-medium break-words">{line.itemName}</p>
                    <p className="text-xs text-muted-foreground">{line.itemSku}</p>
                    {itemError ? <p className="text-xs text-destructive">{itemError}</p> : null}
                  </div>
                  {columns.map((column) => (
                    <div key={column.id} className="min-w-0">
                      {cell(line, index, column)}
                    </div>
                  ))}
                  {disabled ? (
                    <span />
                  ) : (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="col-span-2 justify-self-end md:col-span-1"
                      aria-label={`Remove line ${index + 1}`}
                      onClick={() => remove(index)}
                    >
                      <Trash2Icon />
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      {disabled ? null : (
        <div ref={searchRef} className="max-w-xl">
          <ItemCombobox search={searchItems} onSelect={(item) => void add(item)} placeholder={itemPlaceholder} />
        </div>
      )}
      {errors.lines ? <p className="text-sm text-destructive">{errors.lines}</p> : null}
    </div>
  );
}
