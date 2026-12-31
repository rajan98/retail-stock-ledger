"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ActionConfirmDialog } from "@/components/shared/action-confirm-dialog";
import { createDataTableColumnHelper, DataTable, type DataTableFilter } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { MoneyText } from "@/components/shared/money-text";
import { QtyText } from "@/components/shared/qty-text";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/core/errors";
import { formatRate } from "@/core/money";
import { CATALOG_COLUMNS, type CatalogColumn } from "@/core/settings/store-profile";
import type { ItemListRow } from "../../queries/items";
import { conversionText, packSizeText } from "./format";

export type ItemsTableProps = {
  rows: ItemListRow[];
  totalCount: number;
  pageSize: number;
  /** The list's own path; `new` and `[itemId]` are below it. */
  itemsPath: string;
  /** Columns of the store profile, in display order; the others are hidden until chosen. */
  columns: CatalogColumn[];
  labels: Record<CatalogColumn, string>;
  filters: DataTableFilter[];
  /** Stock on hand by item id (base unit); adds the "On hand" column. */
  onHand?: Record<string, string>;
  /** Present when the user may write the catalog. */
  onSetActive?: (values: { id: string; isActive: boolean }) => Promise<ActionResult<unknown>>;
};

const column = createDataTableColumnHelper<ItemListRow>();

function profileColumn(id: CatalogColumn, header: string) {
  switch (id) {
    case "sku":
      return column.accessor("sku", { id, header, meta: { sortable: true } });
    case "brand":
      return column.accessor((row) => row.brandName ?? "—", { id, header, meta: { sortable: true } });
    case "shade":
      return column.accessor((row) => row.shade ?? "—", { id, header });
    case "pack_size":
      return column.accessor((row) => packSizeText(row.packSize, row.packUnitCode), { id, header });
    case "unit":
      return column.accessor((row) => row.baseUnitCode, { id, header });
    case "pack_conversion":
      return column.accessor(
        (row) => row.conversions.map((c) => conversionText(c, row.baseUnitCode)).join(", ") || "—",
        { id, header },
      );
    case "hsn":
      return column.accessor((row) => row.hsnCode ?? "—", { id, header });
    case "mrp":
      return column.accessor((row) => row.mrp, {
        id,
        header,
        meta: { align: "right", sortable: true },
        cell: ({ row }) => <MoneyText value={row.original.mrp} />,
      });
  }
}

/** Item list with the store profile's columns, search, filters and activate or deactivate. */
export function ItemsTable({
  rows,
  totalCount,
  pageSize,
  itemsPath,
  columns: visible,
  labels,
  filters,
  onHand,
  onSetActive,
}: ItemsTableProps) {
  const [target, setTarget] = useState<ItemListRow | null>(null);
  const hiddenColumns = CATALOG_COLUMNS.filter((id) => !visible.includes(id));

  const columns = useMemo(
    () =>
      column.columns([
        column.accessor("name", {
          header: "Item",
          meta: { sortable: true, mobile: "title" },
          cell: ({ row }) => (
            <Link href={`${itemsPath}/${row.original.id}`} className="font-medium underline-offset-4 hover:underline">
              {row.original.name}
            </Link>
          ),
        }),
        ...[...visible, ...CATALOG_COLUMNS.filter((id) => !visible.includes(id))].map((id) =>
          profileColumn(id, labels[id]),
        ),
        ...(onHand
          ? [
              column.accessor((row) => onHand[row.id] ?? null, {
                id: "onHand",
                header: "On hand",
                meta: { align: "right" },
                cell: ({ row }) => <QtyText value={onHand[row.original.id]} unitCode={row.original.baseUnitCode} />,
              }),
            ]
          : []),
        column.accessor((row) => row.sellingPrice, {
          id: "price",
          header: "Selling price",
          meta: { align: "right", sortable: true },
          cell: ({ row }) => (row.original.sellingPrice ? formatRate(row.original.sellingPrice) : "—"),
        }),
        column.accessor((row) => row.isActive, {
          id: "status",
          header: "Status",
          cell: ({ row }) => <StatusBadge status={row.original.isActive ? "active" : "inactive"} />,
        }),
      ]),
    [itemsPath, visible, labels, onHand],
  );

  return (
    <>
      <DataTable
        columns={columns}
        rows={rows}
        totalCount={totalCount}
        pageSize={pageSize}
        getRowId={(row) => row.id}
        searchPlaceholder="Search items"
        filters={filters}
        initialColumnVisibility={Object.fromEntries(hiddenColumns.map((id) => [id, false]))}
        rowActions={(row) => [
          { label: onSetActive ? "Edit" : "View", href: `${itemsPath}/${row.id}` },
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
            title="No items yet"
            action={
              onSetActive ? (
                <Button asChild>
                  <Link href={`${itemsPath}/new`}>Add item</Link>
                </Button>
              ) : undefined
            }
          />
        }
      />
      {target && onSetActive ? (
        <ActionConfirmDialog
          title={`${target.isActive ? "Deactivate" : "Activate"} ${target.name}?`}
          description={
            target.isActive
              ? "The item is hidden from sales and search. Its records are kept and you can activate it again."
              : "The item can be bought and sold again."
          }
          confirmLabel={target.isActive ? "Deactivate" : "Activate"}
          destructive={target.isActive}
          action={() => onSetActive({ id: target.id, isActive: !target.isActive })}
          successMessage={target.isActive ? "Item deactivated." : "Item activated."}
          onClose={() => setTarget(null)}
        />
      ) : null}
    </>
  );
}
