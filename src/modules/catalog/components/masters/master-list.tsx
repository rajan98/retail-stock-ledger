"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ActionConfirmDialog } from "@/components/shared/action-confirm-dialog";
import {
  createDataTableColumnHelper,
  DataTable,
  type DataTableColumn,
  type DataTableRowAction,
} from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/core/errors";

type MasterRow = { id: string; name: string; isActive: boolean };

export type MasterListProps<T extends MasterRow> = {
  rows: T[];
  /** Columns before the status column; keep the array stable. */
  columns: DataTableColumn<T>[];
  /** Singular, lowercase, e.g. "brand". */
  noun: string;
  /** Plural, lowercase, e.g. "brands". */
  plural: string;
  /** `catalog.write`: without it the list is read-only. */
  canEdit: boolean;
  /** Rows without actions, e.g. system units. */
  isLocked?: (row: T) => boolean;
  /** The create (`row` null) or edit dialog; mounted only while open. */
  renderDialog: (row: T | null, close: () => void) => ReactNode;
  setActive: (row: T, isActive: boolean) => Promise<ActionResult<unknown>>;
};

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** A master list with status, add and edit dialogs and activate or deactivate. Records are never deleted. */
export function MasterList<T extends MasterRow>({
  rows,
  columns,
  noun,
  plural,
  canEdit,
  isLocked,
  renderDialog,
  setActive,
}: MasterListProps<T>) {
  const [editing, setEditing] = useState<{ row: T | null } | null>(null);
  const [toggling, setToggling] = useState<T | null>(null);

  const allColumns = useMemo(() => {
    const column = createDataTableColumnHelper<T>();
    return [
      ...columns,
      ...column.columns([
        column.accessor((row) => row.isActive, {
          id: "status",
          header: "Status",
          cell: ({ row }) => <StatusBadge status={row.original.isActive ? "active" : "inactive"} />,
        }),
      ]),
    ];
  }, [columns]);

  const rowActions = (row: T): DataTableRowAction[] =>
    isLocked?.(row)
      ? []
      : [
          { label: "Edit", onSelect: () => setEditing({ row }) },
          {
            label: row.isActive ? "Deactivate" : "Activate",
            destructive: row.isActive,
            onSelect: () => setToggling(row),
          },
        ];

  const addButton = canEdit ? <Button onClick={() => setEditing({ row: null })}>Add {noun}</Button> : null;

  return (
    <>
      <DataTable
        columns={allColumns}
        rows={rows}
        totalCount={rows.length}
        pageSize={Math.max(rows.length, 1)}
        getRowId={(row) => row.id}
        rowActions={canEdit ? rowActions : undefined}
        toolbar={addButton}
        emptyState={<EmptyState title={`No ${plural} yet`} action={addButton} />}
      />
      {editing ? renderDialog(editing.row, () => setEditing(null)) : null}
      {toggling ? (
        <ActionConfirmDialog
          title={`${toggling.isActive ? "Deactivate" : "Activate"} ${toggling.name}?`}
          description={
            toggling.isActive
              ? `The ${noun} is no longer offered for new records. Existing items keep it.`
              : `${capitalize(plural)} that are active can be chosen again.`
          }
          confirmLabel={toggling.isActive ? "Deactivate" : "Activate"}
          destructive={toggling.isActive}
          action={() => setActive(toggling, !toggling.isActive)}
          successMessage={`${capitalize(noun)} ${toggling.isActive ? "deactivated" : "activated"}.`}
          onClose={() => setToggling(null)}
        />
      ) : null}
    </>
  );
}
