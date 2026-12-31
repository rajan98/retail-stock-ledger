"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { createDataTableColumnHelper, DataTable, type DataTableFilter } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { MoneyText } from "@/components/shared/money-text";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import type { Customer } from "../../queries/customers";
import { CUSTOMER_TYPE_LABELS } from "../../types";
import { ActiveToggleDialog, amountColumn, nameColumn, type PartyAmounts, type SetPartyActive } from "./table-parts";

export type CustomersTableProps = {
  rows: Customer[];
  totalCount: number;
  pageSize: number;
  /** The list's own path; `new` and `[id]` are below it. */
  basePath: string;
  filters: DataTableFilter[];
  /** Amount receivable by customer id; adds the "Receivable" column. */
  balances?: PartyAmounts;
  /** Overdue amount by customer id; adds the "Overdue" column. */
  overdue?: PartyAmounts;
  /** Present when the user may write customers. */
  onSetActive?: SetPartyActive;
};

const column = createDataTableColumnHelper<Customer>();

function creditLimit(row: Customer) {
  if (!row.creditEnabled) return "—";
  return row.creditLimit === null ? "No limit" : <MoneyText value={row.creditLimit} />;
}

/** Customer list with search, type and status filters and activate or deactivate (never the walk-in customer). */
export function CustomersTable({
  rows,
  totalCount,
  pageSize,
  basePath,
  filters,
  balances,
  overdue,
  onSetActive,
}: CustomersTableProps) {
  const [target, setTarget] = useState<Customer | null>(null);
  const columns = useMemo(
    () =>
      column.columns([
        nameColumn<Customer>("Customer", basePath),
        column.accessor("code", { header: "Code", meta: { sortable: true } }),
        column.accessor((row) => row.phone ?? "—", { id: "phone", header: "Phone" }),
        column.accessor((row) => CUSTOMER_TYPE_LABELS[row.customerType], { id: "type", header: "Type" }),
        column.accessor((row) => row.creditLimit, {
          id: "creditLimit",
          header: "Credit limit",
          meta: { align: "right" },
          cell: ({ row }) => creditLimit(row.original),
        }),
        ...(balances ? [amountColumn<Customer>("balance", "Receivable", balances)] : []),
        ...(overdue ? [amountColumn<Customer>("overdue", "Overdue", overdue)] : []),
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
        searchPlaceholder="Search customers"
        filters={filters}
        rowActions={(row) => [
          { label: onSetActive ? "Edit" : "View", href: `${basePath}/${row.id}` },
          ...(onSetActive && !row.isWalkIn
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
            title="No customers yet"
            action={
              onSetActive ? (
                <Button asChild>
                  <Link href={`${basePath}/new`}>Add customer</Link>
                </Button>
              ) : undefined
            }
          />
        }
      />
      {target && onSetActive ? (
        <ActiveToggleDialog target={target} noun="customer" onSetActive={onSetActive} onClose={() => setTarget(null)} />
      ) : null}
    </>
  );
}
