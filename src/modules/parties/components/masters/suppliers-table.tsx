"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { createDataTableColumnHelper, DataTable, type DataTableFilter } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { GST_STATES } from "@/core/tenancy/types";
import type { Supplier } from "../../queries/suppliers";
import { ActiveToggleDialog, amountColumn, nameColumn, type PartyAmounts, type SetPartyActive } from "./table-parts";

export type SuppliersTableProps = {
  rows: Supplier[];
  totalCount: number;
  pageSize: number;
  /** The list's own path; `new` and `[id]` are below it. */
  basePath: string;
  filters: DataTableFilter[];
  /** Amount owed by supplier id; adds the "Balance" column. */
  balances?: PartyAmounts;
  /** Overdue amount by supplier id; adds the "Overdue" column. */
  overdue?: PartyAmounts;
  /** Present when the user may write suppliers. */
  onSetActive?: SetPartyActive;
};

const column = createDataTableColumnHelper<Supplier>();

/** Supplier list with search, status filter and activate or deactivate. */
export function SuppliersTable({
  rows,
  totalCount,
  pageSize,
  basePath,
  filters,
  balances,
  overdue,
  onSetActive,
}: SuppliersTableProps) {
  const [target, setTarget] = useState<Supplier | null>(null);
  const columns = useMemo(
    () =>
      column.columns([
        nameColumn<Supplier>("Supplier", basePath),
        column.accessor("code", { header: "Code", meta: { sortable: true } }),
        column.accessor((row) => row.contactPerson ?? "—", { id: "contact", header: "Contact" }),
        column.accessor((row) => row.phone ?? "—", { id: "phone", header: "Phone" }),
        column.accessor((row) => row.gstin ?? "—", { id: "gstin", header: "GSTIN" }),
        column.accessor((row) => (row.stateCode ? GST_STATES[row.stateCode] : "—"), { id: "state", header: "State" }),
        ...(balances ? [amountColumn<Supplier>("balance", "Balance", balances)] : []),
        ...(overdue ? [amountColumn<Supplier>("overdue", "Overdue", overdue)] : []),
        column.accessor((row) => row.isActive, {
          id: "status",
          header: "Status",
          cell: ({ row }) => <StatusBadge status={row.original.isActive ? "active" : "inactive"} />,
        }),
      ]),
    [basePath, balances, overdue],
  );

  return (
    <>
      <DataTable
        columns={columns}
        rows={rows}
        totalCount={totalCount}
        pageSize={pageSize}
        getRowId={(row) => row.id}
        searchPlaceholder="Search suppliers"
        filters={filters}
        initialColumnVisibility={{ state: false }}
        rowActions={(row) => [
          { label: onSetActive ? "Edit" : "View", href: `${basePath}/${row.id}` },
          ...(onSetActive
            ? [
                {
                  label: row.isActive ? "Deactivate" : "Activate",
                  destructive: row.isActive,
                  onSelect: () => setTarget(row),
                },
              ]
            : []),
        ]}
        emptyState={
          <EmptyState
            title="No suppliers yet"
            action={
              onSetActive ? (
                <Button asChild>
                  <Link href={`${basePath}/new`}>Add supplier</Link>
                </Button>
              ) : undefined
            }
          />
        }
      />
      {target && onSetActive ? (
        <ActiveToggleDialog target={target} noun="supplier" onSetActive={onSetActive} onClose={() => setTarget(null)} />
      ) : null}
    </>
  );
}
