"use client";

import Link from "next/link";
import { useMemo } from "react";
import { createDataTableColumnHelper, DataTable } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { MoneyText } from "@/components/shared/money-text";
import { QtyText } from "@/components/shared/qty-text";
import { D, formatRate } from "@/core/money";
import type { StockCardMovement } from "../../queries/stock";
import { MOVEMENT_TYPE_LABELS } from "../../types";

export type MovementsTableProps = {
  rows: StockCardMovement[];
  totalCount: number;
  pageSize: number;
  /** `/app/{org}/{store}`, for the document links. */
  storePath: string;
  unitCode: string;
  /** The viewer has `cost.view`. */
  showCost: boolean;
};

const column = createDataTableColumnHelper<StockCardMovement>();

const quantity = (value: string, unitCode: string) =>
  D(value).isZero() ? "—" : <QtyText value={value} unitCode={unitCode} />;

function columnsFor(storePath: string, unitCode: string, showCost: boolean) {
  return column.columns([
    column.accessor("businessDate", {
      header: "Date",
      cell: ({ row }) => <DateText value={row.original.businessDate} />,
    }),
    column.accessor((row) => MOVEMENT_TYPE_LABELS[row.movementType], {
      id: "type",
      header: "Type",
      cell: ({ row }) =>
        `${MOVEMENT_TYPE_LABELS[row.original.movementType]}${row.original.reversesMovementId ? " (reversal)" : ""}`,
    }),
    column.accessor("docLabel", {
      header: "Document",
      meta: { mobile: "title" },
      cell: ({ row }) => {
        const { docLabel, docNumber, docPath } = row.original;
        const text = docNumber ? `${docLabel} ${docNumber}` : docLabel;
        return docPath ? (
          <Link href={`${storePath}/${docPath}`} className="font-medium underline-offset-4 hover:underline">
            {text}
          </Link>
        ) : (
          text
        );
      },
    }),
    column.accessor("qtyIn", {
      header: "In",
      meta: { align: "right" },
      cell: ({ row }) => quantity(row.original.qtyIn, unitCode),
    }),
    column.accessor("qtyOut", {
      header: "Out",
      meta: { align: "right" },
      cell: ({ row }) => quantity(row.original.qtyOut, unitCode),
    }),
    column.accessor((row) => row.balanceQtyAfter, {
      id: "balance",
      header: "Balance",
      meta: { align: "right" },
      cell: ({ row }) => <QtyText value={row.original.balanceQtyAfter} unitCode={unitCode} />,
    }),
    ...(showCost
      ? [
          column.accessor((row) => row.unitCost, {
            id: "unitCost",
            header: "Unit cost",
            meta: { align: "right" },
            cell: ({ row }) => (row.original.unitCost ? formatRate(row.original.unitCost) : "—"),
          }),
          column.accessor((row) => row.value, {
            id: "value",
            header: "Value",
            meta: { align: "right" },
            cell: ({ row }) => <MoneyText value={row.original.value} />,
          }),
        ]
      : []),
  ]);
}

/** Movements of one item, newest first, with the running balance. */
export function MovementsTable({ rows, totalCount, pageSize, storePath, unitCode, showCost }: MovementsTableProps) {
  const columns = useMemo(() => columnsFor(storePath, unitCode, showCost), [storePath, unitCode, showCost]);
  return (
    <DataTable
      columns={columns}
      rows={rows}
      totalCount={totalCount}
      pageSize={pageSize}
      getRowId={(row) => row.id}
      emptyState={<EmptyState title="No stock movements yet" />}
    />
  );
}
