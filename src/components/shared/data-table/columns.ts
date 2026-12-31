// Column definitions for DataTable (TanStack Table v9). Client-safe.
import { columnVisibilityFeature, createColumnHelper, tableFeatures, type ColumnDef } from "@tanstack/react-table";

export type DataTableColumnMeta = {
  /** Name in the column menu and mobile cards. Needed when `header` is not a string. */
  label?: string;
  /** Right-align numbers. */
  align?: "right";
  /** The header toggles server sorting; the column id is the `sort` key. */
  sortable?: boolean;
  /** Mobile card mode: `title` heads the card (default: first column), `hidden` leaves the column out. */
  mobile?: "title" | "hidden";
};

export const dataTableFeatures = tableFeatures({
  columnVisibilityFeature,
  columnMeta: {} as DataTableColumnMeta,
});

export type DataTableFeatures = typeof dataTableFeatures;

export type DataTableColumn<TData extends object> = ColumnDef<DataTableFeatures, TData, unknown>;

/**
 * `const column = createDataTableColumnHelper<Row>(); column.columns([column.accessor("name", { header: "Name" })])`.
 * Define columns at module scope or memoize them.
 */
export const createDataTableColumnHelper = <TData extends object>() => createColumnHelper<DataTableFeatures, TData>();
