"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ActionConfirmDialog } from "@/components/shared/action-confirm-dialog";
import { createDataTableColumnHelper, DataTable } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/core/errors";
import { GST_TYPE_LABELS, type Store } from "../types";
import type { StoreActiveInput } from "../validators";

export type StoreRow = Pick<Store, "id" | "code" | "name" | "city" | "gstRegistrationType" | "isActive">;

export type StoresTableProps = {
  stores: StoreRow[];
  /** The list's own path; `new` and `[storeId]` are below it. */
  storesPath: string;
  onSetActive: (values: StoreActiveInput) => Promise<ActionResult<unknown>>;
};

const column = createDataTableColumnHelper<StoreRow>();

/** Stores with status, edit links and activate or deactivate. */
export function StoresTable({ stores, storesPath, onSetActive }: StoresTableProps) {
  const [target, setTarget] = useState<StoreRow | null>(null);

  const columns = useMemo(
    () =>
      column.columns([
        column.accessor("name", {
          header: "Name",
          meta: { mobile: "title" },
          cell: ({ row }) => (
            <Link href={`${storesPath}/${row.original.id}`} className="font-medium underline-offset-4 hover:underline">
              {row.original.name}
            </Link>
          ),
        }),
        column.accessor("code", { header: "Code" }),
        column.accessor((row) => row.city ?? "—", { id: "city", header: "City" }),
        column.accessor((row) => GST_TYPE_LABELS[row.gstRegistrationType], { id: "gst", header: "GST" }),
        column.accessor("isActive", {
          header: "Status",
          cell: ({ row }) => <StatusBadge status={row.original.isActive ? "active" : "inactive"} />,
        }),
      ]),
    [storesPath],
  );

  return (
    <>
      <DataTable
        columns={columns}
        rows={stores}
        totalCount={stores.length}
        pageSize={Math.max(stores.length, 1)}
        getRowId={(row) => row.id}
        rowActions={(row) => [
          { label: "Edit", href: `${storesPath}/${row.id}` },
          {
            label: row.isActive ? "Deactivate" : "Activate",
            destructive: row.isActive,
            onSelect: () => setTarget(row),
          },
        ]}
        emptyState={
          <EmptyState
            title="No stores yet"
            action={
              <Button asChild>
                <Link href={`${storesPath}/new`}>Add store</Link>
              </Button>
            }
          />
        }
      />
      {target ? (
        <ActionConfirmDialog
          title={`${target.isActive ? "Deactivate" : "Activate"} ${target.name}?`}
          description={
            target.isActive
              ? "The store is hidden from the workspace. Its records are kept and you can activate it again."
              : "The store becomes available to its users again and counts against your store limit."
          }
          confirmLabel={target.isActive ? "Deactivate" : "Activate"}
          destructive={target.isActive}
          action={() => onSetActive({ storeId: target.id, isActive: !target.isActive })}
          successMessage={target.isActive ? "Store deactivated." : "Store activated."}
          onClose={() => setTarget(null)}
        />
      ) : null}
    </>
  );
}
