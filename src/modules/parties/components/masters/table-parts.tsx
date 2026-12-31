"use client";

// Parts shared by the supplier and customer lists.
import Link from "next/link";
import { ActionConfirmDialog } from "@/components/shared/action-confirm-dialog";
import { createDataTableColumnHelper } from "@/components/shared/data-table";
import { MoneyText } from "@/components/shared/money-text";
import type { ActionResult } from "@/core/errors";
import type { PartyActiveInput } from "../../validators";

export type PartyAmounts = Record<string, string>;
export type SetPartyActive = (values: PartyActiveInput) => Promise<ActionResult<unknown>>;

export type PartyRow = { id: string; name: string; isActive: boolean };

export function nameColumn<T extends PartyRow>(header: string, basePath: string) {
  const column = createDataTableColumnHelper<T>();
  return column.accessor((row) => row.name, {
    id: "name",
    header,
    meta: { sortable: true, mobile: "title" },
    cell: ({ row }) => (
      <Link href={`${basePath}/${row.original.id}`} className="font-medium underline-offset-4 hover:underline">
        {row.original.name}
      </Link>
    ),
  });
}

/** A right-aligned amount per party id; parties without one show zero. */
export function amountColumn<T extends PartyRow>(id: string, header: string, amounts: PartyAmounts) {
  const column = createDataTableColumnHelper<T>();
  return column.accessor((row) => amounts[row.id] ?? "0", {
    id,
    header,
    meta: { align: "right" },
    cell: ({ row }) => <MoneyText value={amounts[row.original.id] ?? "0"} />,
  });
}

export function ActiveToggleDialog({
  target,
  noun,
  onSetActive,
  onClose,
}: {
  target: PartyRow;
  noun: "supplier" | "customer";
  onSetActive: SetPartyActive;
  onClose: () => void;
}) {
  const verb = target.isActive ? "Deactivate" : "Activate";
  const title = noun === "supplier" ? "Supplier" : "Customer";
  return (
    <ActionConfirmDialog
      title={`${verb} ${target.name}?`}
      description={
        target.isActive
          ? `The ${noun} is hidden from new bills and search. Records are kept and you can activate it again.`
          : `The ${noun} can be used on new bills again.`
      }
      confirmLabel={verb}
      destructive={target.isActive}
      action={() => onSetActive({ id: target.id, isActive: !target.isActive })}
      successMessage={`${title} ${target.isActive ? "deactivated" : "activated"}.`}
      onClose={onClose}
    />
  );
}
