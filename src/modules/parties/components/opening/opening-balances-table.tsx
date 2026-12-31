"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { createDataTableColumnHelper, DataTable, type DataTableFilter } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { FormError, TextAreaField } from "@/components/shared/form/form-fields";
import { MoneyText } from "@/components/shared/money-text";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { useStoreContext } from "@/hooks/use-store-context";
import { cancelOpeningBalanceAction } from "../../opening-balance-actions";
import type { OpeningBalanceRow } from "../../queries/opening-balances";
import type { OpeningDirection } from "../../types";

export type OpeningBalancesTableProps = {
  rows: OpeningBalanceRow[];
  totalCount: number;
  pageSize: number;
  tenant: { orgSlug: string; storeCode: string };
  filters: DataTableFilter[];
  /** False in the read-only consolidated view. */
  canCancel: boolean;
  /** Marks internal balances in the consolidated view. */
  showClass: boolean;
};

const DIRECTION_LABELS: Record<OpeningDirection, string> = {
  payable: "Payable",
  receivable: "Receivable",
  advance: "Advance",
};

const column = createDataTableColumnHelper<OpeningBalanceRow>();

/** Cancels after asking for a reason; the dialog stays open with the error when it fails. */
function CancelDialog({
  row,
  tenant,
  onClose,
}: {
  row: OpeningBalanceRow;
  tenant: OpeningBalancesTableProps["tenant"];
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const cancel = async () => {
    const text = reason.trim();
    if (!text) {
      setError("Enter a reason.");
      return false;
    }
    setError(null);
    const result = await cancelOpeningBalanceAction(tenant, { id: row.id, version: row.version, reason: text });
    if (!result.ok) {
      setError(result.error.message);
      toast.error(result.error.message);
      return false;
    }
    toast.success("Opening balance cancelled.");
    return true;
  };

  return (
    <ConfirmDialog
      title={`Cancel the opening balance of ${row.partyName}?`}
      description="Its ledger entries are reversed. This cannot be undone."
      confirmLabel="Cancel balance"
      cancelLabel="Keep it"
      destructive
      open
      onOpenChange={(open) => !open && onClose()}
      onConfirm={cancel}
    >
      <TextAreaField
        id="opening-cancel-reason"
        label="Reason"
        required
        maxLength={200}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
      />
      <FormError message={error} />
    </ConfirmDialog>
  );
}

/** The store's opening balances with cancel. */
export function OpeningBalancesTable({
  rows,
  totalCount,
  pageSize,
  tenant,
  filters,
  canCancel,
  showClass,
}: OpeningBalancesTableProps) {
  const { readOnly } = useStoreContext();
  const [target, setTarget] = useState<OpeningBalanceRow | null>(null);
  const storePath = `/app/${tenant.orgSlug}/${tenant.storeCode}`;
  const columns = useMemo(
    () =>
      column.columns([
        column.accessor((row) => row.partyName, {
          id: "party",
          header: "Party",
          meta: { mobile: "title" },
          cell: ({ row }) => {
            const list = row.original.partyType === "supplier" ? "suppliers" : "customers";
            return (
              <Link
                href={`${storePath}/${list}/${row.original.partyId}`}
                className="font-medium underline-offset-4 hover:underline"
              >
                {row.original.partyName}
              </Link>
            );
          },
        }),
        column.accessor((row) => (row.partyType === "supplier" ? "Supplier" : "Customer"), {
          id: "type",
          header: "Type",
        }),
        column.accessor((row) => DIRECTION_LABELS[row.direction], { id: "direction", header: "Balance" }),
        column.accessor((row) => row.amount, {
          id: "amount",
          header: "Amount",
          meta: { align: "right" },
          cell: ({ row }) => <MoneyText value={row.original.amount} />,
        }),
        column.accessor((row) => row.balanceDue, {
          id: "due",
          header: "Still due",
          meta: { align: "right" },
          cell: ({ row }) => {
            const { status, direction, balanceDue } = row.original;
            return <MoneyText value={status === "cancelled" || direction === "advance" ? null : balanceDue} />;
          },
        }),
        column.accessor((row) => row.asOfDate, {
          id: "asOf",
          header: "As of",
          cell: ({ row }) => <DateText value={row.original.asOfDate} />,
        }),
        column.accessor((row) => row.docNumber ?? "—", { id: "number", header: "Number" }),
        column.accessor((row) => (row.cancelReason ? `Cancelled: ${row.cancelReason}` : (row.notes ?? "—")), {
          id: "notes",
          header: "Notes",
        }),
        column.accessor((row) => row.status, {
          id: "status",
          header: "Status",
          cell: ({ row }) => (
            <span className="inline-flex flex-wrap justify-end gap-1">
              <StatusBadge status={row.original.status} />
              {showClass && row.original.entryVisibility === "internal" ? (
                <Badge variant="outline">Internal</Badge>
              ) : null}
            </span>
          ),
        }),
      ]),
    [storePath, showClass],
  );

  return (
    <>
      <DataTable
        columns={columns}
        rows={rows}
        totalCount={totalCount}
        pageSize={pageSize}
        getRowId={(row) => row.id}
        searchPlaceholder="Search party or number"
        filters={filters}
        rowActions={(row) =>
          canCancel && !readOnly && row.status === "posted"
            ? [{ label: "Cancel balance", destructive: true, onSelect: () => setTarget(row) }]
            : []
        }
        emptyState={<EmptyState title="No opening balances yet" />}
      />
      {target ? <CancelDialog row={target} tenant={tenant} onClose={() => setTarget(null)} /> : null}
    </>
  );
}
