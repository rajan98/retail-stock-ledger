"use client";

import Link from "next/link";
import { parseAsInteger, parseAsString, useQueryStates } from "nuqs";
import { useMemo, useTransition } from "react";
import { createDataTableColumnHelper, DataTable } from "@/components/shared/data-table";
import { DateRangePicker } from "@/components/shared/date-range-picker";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { DOC_STATUSES } from "@/core/db/columns";
import type { AdjustmentListRow } from "../../queries/adjustments";
import { ADJUSTMENT_REASON_LABELS, ADJUSTMENT_REASONS } from "../../types";

export type AdjustmentsTableProps = {
  rows: AdjustmentListRow[];
  totalCount: number;
  pageSize: number;
  /** The list's own path; `new` and `[id]` are below it. */
  basePath: string;
  /** Today in the store's time zone. */
  today: string;
  canWrite: boolean;
};

const column = createDataTableColumnHelper<AdjustmentListRow>();

const STATUS_LABELS = { draft: "Draft", posted: "Posted", cancelled: "Cancelled" };

export function AdjustmentsTable({ rows, totalCount, pageSize, basePath, today, canWrite }: AdjustmentsTableProps) {
  const [pending, startTransition] = useTransition();
  const [range, setRange] = useQueryStates(
    { from: parseAsString, to: parseAsString, page: parseAsInteger },
    { shallow: false, startTransition },
  );

  const columns = useMemo(
    () =>
      column.columns([
        column.accessor("docNumber", {
          id: "number",
          header: "Number",
          meta: { sortable: true, mobile: "title" },
          cell: ({ row }) => (
            <Link href={`${basePath}/${row.original.id}`} className="font-medium underline-offset-4 hover:underline">
              {row.original.docNumber ?? "Draft"}
            </Link>
          ),
        }),
        column.accessor("adjustmentDate", {
          id: "date",
          header: "Date",
          meta: { sortable: true },
          cell: ({ row }) => <DateText value={row.original.adjustmentDate} />,
        }),
        column.accessor((row) => ADJUSTMENT_REASON_LABELS[row.reason], { id: "reason", header: "Reason" }),
        column.accessor("lineCount", { id: "lines", header: "Lines", meta: { align: "right" } }),
        column.accessor("status", {
          id: "status",
          header: "Status",
          cell: ({ row }) => <StatusBadge status={row.original.status} />,
        }),
      ]),
    [basePath],
  );

  return (
    <div className="flex flex-col gap-3" aria-busy={pending}>
      <DateRangePicker
        value={{ from: range.from ?? "", to: range.to ?? "" }}
        onChange={(next) => void setRange({ from: next.from || null, to: next.to || null, page: null })}
        today={today}
      />
      <DataTable
        columns={columns}
        rows={rows}
        totalCount={totalCount}
        pageSize={pageSize}
        getRowId={(row) => row.id}
        searchPlaceholder="Search number or notes"
        filters={[
          {
            key: "status",
            label: "Status",
            options: DOC_STATUSES.map((value) => ({ value, label: STATUS_LABELS[value] })),
          },
          {
            key: "reason",
            label: "Reason",
            options: ADJUSTMENT_REASONS.map((value) => ({ value, label: ADJUSTMENT_REASON_LABELS[value] })),
          },
        ]}
        rowActions={(row) => [{ label: "View", href: `${basePath}/${row.id}` }]}
        emptyState={
          range.from || range.to ? (
            <EmptyState title="No adjustments in these dates" />
          ) : (
            <EmptyState
              title="No adjustments yet"
              action={
                canWrite ? (
                  <Button asChild>
                    <Link href={`${basePath}/new`}>New adjustment</Link>
                  </Button>
                ) : undefined
              }
            />
          )
        }
      />
    </div>
  );
}
