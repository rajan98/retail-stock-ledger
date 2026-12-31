"use client";

import { useState } from "react";
import { ActionConfirmDialog } from "@/components/shared/action-confirm-dialog";
import { createDataTableColumnHelper, DataTable, type DataTableRowAction } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { MIN_PASSWORD_LENGTH } from "@/core/auth/password";
import { USER_STATUSES } from "@/core/auth/types";
import { useActionForm } from "@/hooks/use-action-form";
import { setSuperAdminAction, setUserPasswordAction, setUserStatusAction } from "../actions";
import { PLATFORM_TIME_ZONE, type PlatformUserListItem } from "../types";
import { userPasswordSchema } from "../validators";
import { FormError, FormField } from "@/components/shared/form/form-fields";

const column = createDataTableColumnHelper<PlatformUserListItem>();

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
  column.accessor("platformRole", {
    header: "Platform role",
    cell: ({ row }) => (row.original.platformRole === "super_admin" ? "Super admin" : "—"),
  }),
  column.accessor("status", { header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> }),
  column.accessor("lastLoginAt", {
    header: "Last login",
    cell: ({ row }) => <DateText value={row.original.lastLoginAt} timeZone={PLATFORM_TIME_ZONE} withTime />,
  }),
  column.accessor("orgCount", { header: "Organizations", meta: { align: "right" } }),
]);

const filters = [
  {
    key: "status",
    label: "Status",
    options: USER_STATUSES.map((status) => ({ value: status, label: status === "active" ? "Active" : "Disabled" })),
  },
];

type Change = { kind: "status" | "demote"; user: PlatformUserListItem };

/** Texts and action of a change that only needs a confirmation. Promotion asks for a password instead. */
function describe({ kind, user }: Change) {
  if (kind === "demote") {
    return {
      title: `Remove ${user.name} as super admin?`,
      description: "They lose the platform console. Organization memberships are unchanged.",
      label: "Remove super admin",
      destructive: true,
      done: "Super admin removed.",
      run: () => setSuperAdminAction({ userId: user.id, superAdmin: false }),
    };
  }
  return user.status === "active"
    ? {
        title: `Disable ${user.name}?`,
        description: "They are signed out everywhere and cannot sign in to any organization.",
        label: "Disable",
        destructive: true,
        done: "Account disabled.",
        run: () => setUserStatusAction({ userId: user.id, status: "disabled" }),
      }
    : {
        title: `Enable ${user.name}?`,
        description: "They can sign in again with their earlier access.",
        label: "Enable",
        destructive: false,
        done: "Account enabled.",
        run: () => setUserStatusAction({ userId: user.id, status: "active" }),
      };
}

type PasswordChange = { user: PlatformUserListItem; promote: boolean };

/** Sets a new password, alone or together with the super admin role. Mounted only while open. */
function PasswordDialog({ user, promote, onClose }: PasswordChange & { onClose: () => void }) {
  const { form, onSubmit, pending, formError } = useActionForm({
    schema: userPasswordSchema,
    action: (values: { userId: string; password: string }) =>
      promote ? setSuperAdminAction({ ...values, superAdmin: true }) : setUserPasswordAction(values),
    defaultValues: { userId: user.id, password: "" },
    successMessage: promote ? "Super admin added." : "Password set.",
    onSuccess: onClose,
  });
  const { errors } = form.formState;
  const submitLabel = promote ? "Make super admin" : "Set password";

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{promote ? `Make ${user.name} a super admin?` : `Set password for ${user.name}`}</DialogTitle>
          <DialogDescription>
            {promote
              ? "They can manage every organization and account on the platform. A new password is set and they are signed out everywhere. Tell it to them in person."
              : "They are signed out everywhere and sign in with the new password. Tell it to them in person."}
          </DialogDescription>
        </DialogHeader>
        <form method="post" onSubmit={onSubmit} noValidate>
          <FieldGroup>
            <FormError message={formError} />
            <FormField
              id="user-password"
              label="New password"
              error={errors.password}
              description={`At least ${MIN_PASSWORD_LENGTH} characters.`}
            >
              <Input
                id="user-password"
                type="password"
                autoComplete="new-password"
                aria-invalid={Boolean(errors.password)}
                {...form.register("password")}
              />
            </FormField>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "Saving…" : submitLabel}
              </Button>
            </DialogFooter>
          </FieldGroup>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** All accounts with disable or enable, set password and super admin changes. */
export function PlatformUsersTable({
  rows,
  totalCount,
  pageSize,
}: {
  rows: PlatformUserListItem[];
  totalCount: number;
  pageSize: number;
}) {
  const [change, setChange] = useState<Change | null>(null);
  const [passwordFor, setPasswordFor] = useState<PasswordChange | null>(null);

  // Nothing here applies to oneself; the own password is changed on the Account page.
  const rowActions = (user: PlatformUserListItem): DataTableRowAction[] =>
    user.isSelf
      ? [{ label: "Change my password", href: "/account/password" }]
      : [
          { label: "Set password", onSelect: () => setPasswordFor({ user, promote: false }) },
          user.platformRole === "super_admin"
            ? { label: "Remove super admin", onSelect: () => setChange({ kind: "demote", user }) }
            : { label: "Make super admin", onSelect: () => setPasswordFor({ user, promote: true }) },
          {
            label: user.status === "active" ? "Disable" : "Enable",
            destructive: user.status === "active",
            onSelect: () => setChange({ kind: "status", user }),
          },
        ];

  const details = change ? describe(change) : null;

  return (
    <>
      <DataTable
        columns={columns}
        rows={rows}
        totalCount={totalCount}
        pageSize={pageSize}
        getRowId={(row) => row.id}
        searchPlaceholder="Search name or email"
        filters={filters}
        rowActions={rowActions}
      />
      {passwordFor ? <PasswordDialog {...passwordFor} onClose={() => setPasswordFor(null)} /> : null}
      {details ? (
        <ActionConfirmDialog
          title={details.title}
          description={details.description}
          confirmLabel={details.label}
          destructive={details.destructive}
          action={details.run}
          successMessage={details.done}
          onClose={() => setChange(null)}
        />
      ) : null}
    </>
  );
}
