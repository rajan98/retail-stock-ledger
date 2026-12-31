"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { createDataTableColumnHelper, DataTable, type DataTableRowAction } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/core/errors";
import type { OrgRole } from "@/core/tenancy/types";
import type { MemberListItem } from "../types";
import type { MemberStatusInput } from "../validators";
import { FormError } from "@/components/shared/form/form-fields";
import { ROLE_LABELS, type MemberStoreOption } from "./member-access-fields";
import {
  AddMemberDialog,
  EditMemberDialog,
  SetPasswordDialog,
  type MemberCreateValues,
  type MemberPasswordValues,
  type MemberUpdateValues,
} from "./member-dialogs";

export type MembersManagerProps = {
  members: MemberListItem[];
  /** Every store of the organization. */
  stores: MemberStoreOption[];
  /** The reader's organization role; null for the super admin. */
  actorRole: OrgRole | null;
  onCreate: (values: MemberCreateValues) => Promise<ActionResult<{ existingAccount: boolean }>>;
  onUpdate: (values: MemberUpdateValues) => Promise<ActionResult<unknown>>;
  onSetStatus: (values: MemberStatusInput) => Promise<ActionResult<unknown>>;
  onSetPassword: (values: MemberPasswordValues) => Promise<ActionResult<unknown>>;
};

type OpenDialog = { type: "add" } | { type: "edit" | "password" | "status"; member: MemberListItem };

const storeNames = (member: MemberListItem) =>
  member.allStores ? "All stores" : member.stores.map((store) => store.name).join(", ") || "None";

const column = createDataTableColumnHelper<MemberListItem>();

const columns = column.columns([
  column.accessor("name", {
    header: "User",
    meta: { mobile: "title" },
    cell: ({ row }) => (
      <div className="min-w-0">
        <div className="font-medium">
          {row.original.name}
          {row.original.isSelf ? <span className="text-muted-foreground"> (you)</span> : null}
        </div>
        <div className="truncate text-sm font-normal text-muted-foreground">{row.original.email}</div>
      </div>
    ),
  }),
  column.accessor((row) => ROLE_LABELS[row.role], { id: "role", header: "Role" }),
  column.accessor(storeNames, { id: "stores", header: "Stores" }),
  column.accessor("status", {
    header: "Status",
    cell: ({ row }) => (
      <span className="inline-flex flex-wrap justify-end gap-1">
        <StatusBadge status={row.original.status} />
        {row.original.userDisabled ? <StatusBadge status="disabled" label="Account disabled" tone="red" /> : null}
      </span>
    ),
  }),
]);

/** Member list with add, role and access, password and disable dialogs. Server actions are passed in. */
export function MembersManager({
  members,
  stores,
  actorRole,
  onCreate,
  onUpdate,
  onSetStatus,
  onSetPassword,
}: MembersManagerProps) {
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  const close = () => {
    setDialog(null);
    setStatusError(null);
  };

  // Active stores, plus inactive ones the member already has, so saving does not silently drop them.
  const storeOptions = (member?: MemberListItem) =>
    stores.filter((store) => store.isActive || member?.stores.some((assigned) => assigned.id === store.id));

  const rowActions = (member: MemberListItem): DataTableRowAction[] => [
    ...(member.canManage ? [{ label: "Role and access", onSelect: () => setDialog({ type: "edit", member }) }] : []),
    ...(member.canSetPassword
      ? [{ label: "Set password", onSelect: () => setDialog({ type: "password", member }) }]
      : []),
    ...(member.canManage
      ? [
          {
            label: member.status === "active" ? "Disable" : "Reactivate",
            destructive: member.status === "active",
            onSelect: () => setDialog({ type: "status", member }),
          },
        ]
      : []),
  ];

  const statusTarget = dialog?.type === "status" ? dialog.member : null;
  const disabling = statusTarget?.status === "active";

  const confirmStatus = async () => {
    if (!statusTarget) return true;
    setStatusError(null);
    const result = await onSetStatus({
      membershipId: statusTarget.membershipId,
      status: disabling ? "disabled" : "active",
    });
    if (!result.ok) {
      setStatusError(result.error.message);
      toast.error(result.error.message);
      return false;
    }
    toast.success(disabling ? "User disabled." : "User reactivated.");
    return true;
  };

  const addButton = <Button onClick={() => setDialog({ type: "add" })}>Add user</Button>;

  return (
    <>
      <DataTable
        columns={columns}
        rows={members}
        totalCount={members.length}
        pageSize={Math.max(members.length, 1)}
        getRowId={(row) => row.membershipId}
        rowActions={rowActions}
        toolbar={addButton}
        emptyState={<EmptyState title="No users yet" action={addButton} />}
      />

      {dialog?.type === "add" ? (
        <AddMemberDialog stores={storeOptions()} actorRole={actorRole} onCreate={onCreate} onClose={close} />
      ) : null}
      {dialog?.type === "edit" ? (
        <EditMemberDialog
          member={dialog.member}
          stores={storeOptions(dialog.member)}
          actorRole={actorRole}
          onUpdate={onUpdate}
          onClose={close}
        />
      ) : null}
      {dialog?.type === "password" ? (
        <SetPasswordDialog member={dialog.member} onSetPassword={onSetPassword} onClose={close} />
      ) : null}

      <ConfirmDialog
        open={statusTarget !== null}
        onOpenChange={(open) => !open && close()}
        title={`${disabling ? "Disable" : "Reactivate"} ${statusTarget?.name ?? "user"}?`}
        description={
          disabling
            ? `They lose access to this organization until reactivated.${statusTarget?.isSelf ? " This is your own membership." : ""}`
            : "They get their earlier role and store access back and count against your user limit."
        }
        confirmLabel={disabling ? "Disable" : "Reactivate"}
        destructive={disabling}
        onConfirm={confirmStatus}
      >
        <FormError message={statusError} />
      </ConfirmDialog>
    </>
  );
}
