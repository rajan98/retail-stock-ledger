"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { createDataTableColumnHelper, DataTable } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/core/errors";
import type { Store } from "../types";
import type { StoreActiveInput } from "../validators";
import { FormError } from "@/components/shared/form/form-fields";
import { GST_TYPE_LABELS } from "./store-form";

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
  const [error, setError] = useState<string | null>(null);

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

  const close = () => {
    setTarget(null);
    setError(null);
  };

  const confirm = async () => {
    if (!target) return true;
    setError(null);
    const result = await onSetActive({ storeId: target.id, isActive: !target.isActive });
    if (!result.ok) {
      setError(result.error.message);
      toast.error(result.error.message);
      return false;
    }
    toast.success(target.isActive ? "Store deactivated." : "Store activated.");
    return true;
  };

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
      <ConfirmDialog
        open={target !== null}
        onOpenChange={(open) => !open && close()}
        title={target?.isActive ? `Deactivate ${target.name}?` : `Activate ${target?.name ?? "store"}?`}
        description={
          target?.isActive
            ? "The store is hidden from the workspace. Its records are kept and you can activate it again."
            : "The store becomes available to its users again and counts against your store limit."
        }
        confirmLabel={target?.isActive ? "Deactivate" : "Activate"}
        destructive={target?.isActive ?? false}
        onConfirm={confirm}
      >
        <FormError message={error} />
      </ConfirmDialog>
    </>
  );
}
