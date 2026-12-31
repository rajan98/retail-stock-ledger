"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { createDataTableColumnHelper, DataTable, type DataTableFilter } from "@/components/shared/data-table";
import { QtyInput, RateInput } from "@/components/shared/form/decimal-inputs";
import { FormError } from "@/components/shared/form/form-fields";
import { MoneyText } from "@/components/shared/money-text";
import { Button } from "@/components/ui/button";
import type { CatalogColumn } from "@/core/settings/store-profile";
import type { ActionResult } from "@/core/errors";
import type { ItemListRow } from "../../queries/items";
import { bulkPricingSchema } from "../../validators";
import { decimalText } from "./format";

type Field = "sellingPrice" | "reorderLevel";
type Values = Record<Field, string>;
/** Rows with unsaved input, kept across pages and filters; `version` is the one the first edit started from. */
type Edits = Record<string, Values & { version: number }>;

const original = (row: ItemListRow): Values => ({
  sellingPrice: decimalText(row.sellingPrice),
  reorderLevel: decimalText(row.reorderLevel),
});

const GridContext = createContext<{
  edits: Edits;
  invalid: ReadonlySet<string>;
  change: (row: ItemListRow, field: Field, value: string) => void;
} | null>(null);

function PriceCell({ row, field }: { row: ItemListRow; field: Field }) {
  const { edits, invalid, change } = useContext(GridContext)!;
  const Input = field === "sellingPrice" ? RateInput : QtyInput;
  return (
    <Input
      aria-label={`${field === "sellingPrice" ? "Selling price" : "Reorder level"} of ${row.name}`}
      aria-invalid={invalid.has(`${row.id}.${field}`)}
      className="ml-auto w-28 text-right"
      value={(edits[row.id] ?? original(row))[field]}
      onChange={(event) => change(row, field, event.target.value)}
    />
  );
}

const column = createDataTableColumnHelper<ItemListRow>();

const columnsFor = (labels: Record<CatalogColumn, string>) =>
  column.columns([
    column.accessor("name", {
      header: "Item",
      meta: { mobile: "title" },
      cell: ({ row }) => (
        <div>
          <div className="font-medium">{row.original.name}</div>
          <div className="text-xs text-muted-foreground">{row.original.sku}</div>
        </div>
      ),
    }),
    column.accessor((row) => row.brandName ?? "—", { id: "brand", header: labels.brand }),
    column.accessor((row) => row.mrp, {
      id: "mrp",
      header: labels.mrp,
      meta: { align: "right" },
      cell: ({ row }) => <MoneyText value={row.original.mrp} />,
    }),
    column.accessor((row) => row.sellingPrice, {
      id: "price",
      header: "Selling price (₹)",
      meta: { label: "Selling price", align: "right" },
      cell: ({ row }) => <PriceCell row={row.original} field="sellingPrice" />,
    }),
    column.accessor((row) => row.reorderLevel, {
      id: "reorder",
      header: "Reorder level",
      meta: { align: "right" },
      cell: ({ row }) => <PriceCell row={row.original} field="reorderLevel" />,
    }),
  ]);

export type BulkPricingGridProps = {
  rows: ItemListRow[];
  totalCount: number;
  pageSize: number;
  filters: DataTableFilter[];
  /** The store's field labels. */
  labels: Record<CatalogColumn, string>;
  onSave: (values: {
    rows: ({ itemId: string; version: number } & Values)[];
  }) => Promise<ActionResult<{ updated: number }>>;
};

/** Selling prices and reorder levels of many items at once; only edited rows are sent. */
export function BulkPricingGrid({ rows, totalCount, pageSize, filters, labels, onSave }: BulkPricingGridProps) {
  const columns = useMemo(() => columnsFor(labels), [labels]);
  const [edits, setEdits] = useState<Edits>({});
  const [invalid, setInvalid] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const changed = Object.keys(edits).length;

  useEffect(() => {
    if (changed === 0) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed]);

  const change = (row: ItemListRow, field: Field, value: string) =>
    setEdits((current) => {
      const before = original(row);
      const next = { ...(current[row.id] ?? { ...before, version: row.storeVersion }), [field]: value };
      const rest = { ...current };
      if (next.sellingPrice === before.sellingPrice && next.reorderLevel === before.reorderLevel) delete rest[row.id];
      else rest[row.id] = next;
      return rest;
    });

  const reset = () => {
    setEdits({});
    setInvalid(new Set());
    setError(null);
  };

  const save = async () => {
    const values = { rows: Object.entries(edits).map(([itemId, row]) => ({ itemId, ...row })) };
    const parsed = bulkPricingSchema.safeParse(values);
    if (!parsed.success) {
      setInvalid(
        new Set(parsed.error.issues.map((i) => `${values.rows[Number(i.path[1])]?.itemId}.${String(i.path[2])}`)),
      );
      setError(values.rows.length > 500 ? "Save at most 500 items at a time." : "Please check the highlighted fields.");
      return;
    }
    setInvalid(new Set());
    setError(null);
    setSaving(true);
    const result = await onSave(values);
    setSaving(false);
    if (!result.ok) {
      setError(result.error.message);
      toast.error(result.error.message);
      return;
    }
    toast.success(`Updated ${result.data.updated} ${result.data.updated === 1 ? "item" : "items"}.`);
    reset();
  };

  return (
    <GridContext.Provider value={{ edits, invalid, change }}>
      <div className="flex flex-col gap-3">
        <FormError message={error} />
        <DataTable
          columns={columns}
          rows={rows}
          totalCount={totalCount}
          pageSize={pageSize}
          getRowId={(row) => row.id}
          searchPlaceholder="Search items"
          filters={filters}
        />
        <div className="sticky bottom-0 flex flex-wrap items-center justify-end gap-2 border-t bg-background py-3">
          <p className="mr-auto text-sm text-muted-foreground" aria-live="polite">
            {changed === 0 ? "No unsaved changes" : `${changed} unsaved ${changed === 1 ? "item" : "items"}`}
          </p>
          <Button variant="outline" disabled={changed === 0 || saving} onClick={reset}>
            Discard
          </Button>
          <Button disabled={changed === 0 || saving} onClick={() => void save()}>
            {saving ? "Saving…" : "Save changes"}
          </Button>
        </div>
      </div>
    </GridContext.Provider>
  );
}
