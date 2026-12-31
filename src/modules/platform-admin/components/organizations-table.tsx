"use client";

import Link from "next/link";
import { createDataTableColumnHelper, DataTable } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { ORG_STATUSES } from "@/core/tenancy/types";
import type { OrganizationListItem } from "@/modules/tenancy/types";
import { PLATFORM_TIME_ZONE } from "../types";

const column = createDataTableColumnHelper<OrganizationListItem>();

const usage = (used: number, max: number) => (
  <span className={used > max ? "font-medium text-destructive" : undefined}>
    {used} / {max}
  </span>
);

const columns = column.columns([
  column.accessor("name", {
    header: "Organization",
    meta: { mobile: "title", sortable: true },
    cell: ({ row }) => (
      <div className="min-w-0">
        <Link href={`/platform/orgs/${row.original.id}`} className="font-medium underline-offset-4 hover:underline">
          {row.original.name}
        </Link>
        <div className="truncate text-sm font-normal text-muted-foreground">{row.original.slug}</div>
      </div>
    ),
  }),
  column.accessor("status", {
    header: "Status",
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  }),
  column.accessor("storesUsed", {
    header: "Stores",
    meta: { align: "right" },
    cell: ({ row }) => usage(row.original.storesUsed, row.original.storesMax),
  }),
  column.accessor("usersUsed", {
    header: "Users",
    meta: { align: "right" },
    cell: ({ row }) => usage(row.original.usersUsed, row.original.usersMax),
  }),
  column.accessor("createdAt", {
    header: "Created",
    meta: { sortable: true },
    cell: ({ row }) => <DateText value={row.original.createdAt} timeZone={PLATFORM_TIME_ZONE} />,
  }),
  column.accessor("lastActivityAt", {
    header: "Last activity",
    cell: ({ row }) => <DateText value={row.original.lastActivityAt} timeZone={PLATFORM_TIME_ZONE} withTime />,
  }),
]);

const filters = [
  {
    key: "status",
    label: "Status",
    options: ORG_STATUSES.map((status) => ({ value: status, label: status.charAt(0).toUpperCase() + status.slice(1) })),
  },
];

/** Server-paginated organizations with usage against limits. */
export function OrganizationsTable({
  rows,
  totalCount,
  pageSize,
}: {
  rows: OrganizationListItem[];
  totalCount: number;
  pageSize: number;
}) {
  return (
    <DataTable
      columns={columns}
      rows={rows}
      totalCount={totalCount}
      pageSize={pageSize}
      getRowId={(row) => row.id}
      searchPlaceholder="Search name or web address"
      filters={filters}
      emptyState={
        <EmptyState
          title="No organizations yet"
          action={
            <Button asChild>
              <Link href="/platform/orgs/new">New organization</Link>
            </Button>
          }
        />
      }
    />
  );
}
