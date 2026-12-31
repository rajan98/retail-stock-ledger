"use client";

import Link from "next/link";
import { useMemo } from "react";
import { createDataTableColumnHelper, DataTable, type DataTableFilter } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { MoneyText } from "@/components/shared/money-text";
import { QtyText } from "@/components/shared/qty-text";
import { formatRate } from "@/core/money";
import type { StockListRow } from "../../queries/stock";
import { StockStatusBadge } from "./stock-status-badge";

export type StockTableProps = {
  rows: StockListRow[];
  totalCount: number;
  pageSize: number;
  /** The stock list's path; item cards are below it. */
  stockPath: string;
  filters: DataTableFilter[];
  /** The viewer has `cost.view`. */
  showCost: boolean;
};

const column = createDataTableColumnHelper<StockListRow>();

const rateText = (value: string | null) => (value ? formatRate(value) : "—");

function columnsFor(stockPath: string, showCost: boolean) {
  return column.columns([
    column.accessor("name", {
      header: "Item",
      meta: { sortable: true, mobile: "title" },
      cell: ({ row }) => (
        <Link href={`${stockPath}/${row.original.itemId}`} className="font-medium underline-offset-4 hover:underline">
          {row.original.name}
        </Link>
      ),
    }),
    column.accessor("sku", { header: "SKU", meta: { sortable: true } }),
    column.accessor((row) => row.brandName ?? "—", { id: "brand", header: "Brand" }),
    column.accessor((row) => row.qtyOnHand, {
      id: "onHand",
      header: "On hand",
      meta: { align: "right", sortable: true },
      cell: ({ row }) => <QtyText value={row.original.qtyOnHand} unitCode={row.original.baseUnitCode} />,
    }),
    column.accessor((row) => row.status, {
      id: "status",
      header: "Status",
      cell: ({ row }) => <StockStatusBadge status={row.original.status} />,
    }),
    column.accessor((row) => row.reorderLevel, {
      id: "reorderLevel",
      header: "Reorder level",
      meta: { align: "right" },
      cell: ({ row }) => <QtyText value={row.original.reorderLevel} />,
    }),
    ...(showCost
      ? [
          column.accessor((row) => row.avgCost, {
            id: "avgCost",
            header: "Avg cost",
            meta: { align: "right" },
            cell: ({ row }) => rateText(row.original.avgCost),
          }),
          column.accessor((row) => row.stockValue, {
            id: "stockValue",
            header: "Stock value",
            meta: { align: "right" },
            cell: ({ row }) => <MoneyText value={row.original.stockValue} />,
          }),
        ]
      : []),
    column.accessor((row) => row.sellingPrice, {
      id: "sellingPrice",
      header: "Selling price",
      meta: { align: "right" },
      cell: ({ row }) => rateText(row.original.sellingPrice),
    }),
    column.accessor((row) => row.mrp, {
      id: "mrp",
      header: "MRP",
      meta: { align: "right" },
      cell: ({ row }) => <MoneyText value={row.original.mrp} />,
    }),
    column.accessor((row) => row.lastPurchaseDate, {
      id: "lastPurchaseDate",
      header: "Last purchase",
      cell: ({ row }) => <DateText value={row.original.lastPurchaseDate} />,
    }),
    column.accessor((row) => row.lastSaleDate, {
      id: "lastSaleDate",
      header: "Last sale",
      cell: ({ row }) => <DateText value={row.original.lastSaleDate} />,
    }),
  ]);
}

/** Stock list with status chips; the less used columns start hidden. */
export function StockTable({ rows, totalCount, pageSize, stockPath, filters, showCost }: StockTableProps) {
  const columns = useMemo(() => columnsFor(stockPath, showCost), [stockPath, showCost]);
  return (
    <DataTable
      columns={columns}
      rows={rows}
      totalCount={totalCount}
      pageSize={pageSize}
      getRowId={(row) => row.itemId}
      searchPlaceholder="Search items"
      filters={filters}
      initialColumnVisibility={{ sku: false, mrp: false, lastPurchaseDate: false, lastSaleDate: false }}
      emptyState={<EmptyState title="No stock items yet" description="Items that track stock appear here." />}
    />
  );
}
