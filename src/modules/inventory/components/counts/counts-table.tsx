"use client";

import Link from "next/link";
import { useMemo } from "react";
import { createDataTableColumnHelper, DataTable } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import type { CountListRow } from "../../queries/counts";

export type CountsTableProps = {
  rows: CountListRow[];
  totalCount: number;
  pageSize: number;
  /** The counts list's path; `new` and `[id]` are below it. */
  countsPath: string;
  canCreate: boolean;
};

const column = createDataTableColumnHelper<CountListRow>();

const columnsFor = (countsPath: string) =>
  column.columns([
    column.accessor((row) => row.docNumber ?? "Draft", {
      id: "number",
      header: "Count",
      meta: { mobile: "title" },
      cell: ({ row }) => (
        <Link href={`${countsPath}/${row.original.id}`} className="font-medium underline-offset-4 hover:underline">
          {row.original.docNumber ?? "Draft count"}
        </Link>
      ),
    }),
    column.accessor("countDate", { header: "Date", cell: ({ row }) => <DateText value={row.original.countDate} /> }),
    column.accessor("scopeLabel", { header: "Items" }),
    column.accessor((row) => `${row.countedCount} of ${row.lineCount}`, {
      id: "counted",
      header: "Counted",
      meta: { align: "right" },
    }),
    column.accessor("status", { header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> }),
  ]);

/** Stock counts of the store, newest first. */
export function CountsTable({ rows, totalCount, pageSize, countsPath, canCreate }: CountsTableProps) {
  const columns = useMemo(() => columnsFor(countsPath), [countsPath]);
  return (
    <DataTable
      columns={columns}
      rows={rows}
      totalCount={totalCount}
      pageSize={pageSize}
      getRowId={(row) => row.id}
      filters={[
        {
          key: "status",
          label: "Status",
          options: [
            { value: "draft", label: "Draft" },
            { value: "posted", label: "Posted" },
            { value: "cancelled", label: "Cancelled" },
          ],
        },
      ]}
      emptyState={
        <EmptyState
          title="No stock counts yet"
          description="Count the shelves and post the differences."
          action={
            canCreate ? (
              <Button asChild>
                <Link href={`${countsPath}/new`}>New count</Link>
              </Button>
            ) : undefined
          }
        />
      }
    />
  );
}
