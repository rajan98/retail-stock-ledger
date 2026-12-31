"use client";

import Link from "next/link";
import { useMemo } from "react";
import { createDataTableColumnHelper, DataTable, type DataTableFilter } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { PLATFORM_TIME_ZONE, type AuditListItem } from "../types";

const column = createDataTableColumnHelper<AuditListItem>();

const whenColumn = column.accessor("createdAt", {
  header: "When",
  cell: ({ row }) => <DateText value={row.original.createdAt} timeZone={PLATFORM_TIME_ZONE} withTime />,
});

const columns = [
  column.accessor("summary", { header: "What happened", meta: { mobile: "title" } }),
  column.accessor("action", {
    header: "Action",
    cell: ({ row }) => <code className="text-xs">{row.original.action}</code>,
  }),
  column.accessor((row) => row.actorName ?? row.actorEmail ?? "System", {
    id: "actor",
    header: "By",
    cell: ({ row }) => <span title={row.original.actorEmail ?? undefined}>{row.original.actorName ?? "System"}</span>,
  }),
];

const orgColumn = column.accessor("orgName", {
  header: "Organization",
  cell: ({ row }) =>
    row.original.orgId ? (
      <Link href={`/platform/orgs/${row.original.orgId}`} className="underline-offset-4 hover:underline">
        {row.original.orgName ?? "Unknown"}
      </Link>
    ) : (
      "Platform"
    ),
});

/** Server-paginated audit rows. With `orgs`, shows the organization column and its filter. */
export function AuditTable({
  rows,
  totalCount,
  pageSize,
  actions,
  orgs,
}: {
  rows: AuditListItem[];
  totalCount: number;
  pageSize: number;
  actions: string[];
  orgs?: { id: string; name: string }[];
}) {
  const showOrg = Boolean(orgs);
  const tableColumns = useMemo(
    () => column.columns([whenColumn, ...columns, ...(showOrg ? [orgColumn] : [])]),
    [showOrg],
  );
  const filters: DataTableFilter[] = [
    { key: "action", label: "Action", options: actions.map((action) => ({ value: action, label: action })) },
    ...(orgs
      ? [{ key: "org", label: "Organization", options: orgs.map((org) => ({ value: org.id, label: org.name })) }]
      : []),
  ];

  return (
    <DataTable
      columns={tableColumns}
      rows={rows}
      totalCount={totalCount}
      pageSize={pageSize}
      getRowId={(row) => row.id}
      filters={filters}
      emptyState={<EmptyState title="No activity yet" />}
    />
  );
}
