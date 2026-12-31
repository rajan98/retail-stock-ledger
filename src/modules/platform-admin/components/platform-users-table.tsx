"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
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

type Change = { kind: "status" | "role"; user: PlatformUserListItem };

function describe({ kind, user }: Change) {
  if (kind === "status") {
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
  return user.platformRole === "super_admin"
    ? {
        title: `Remove ${user.name} as super admin?`,
        description: "They lose the platform console. Organization memberships are unchanged.",
        label: "Remove super admin",
        destructive: true,
        done: "Super admin removed.",
        run: () => setSuperAdminAction({ userId: user.id, superAdmin: false }),
      }
    : {
        title: `Make ${user.name} a super admin?`,
        description: "They can manage every organization and account on the platform.",
        label: "Make super admin",
        destructive: false,
        done: "Super admin added.",
        run: () => setSuperAdminAction({ userId: user.id, superAdmin: true }),
      };
}

/** Mounted only while open, so every opening starts empty. */
function PasswordDialog({ user, onClose }: { user: PlatformUserListItem; onClose: () => void }) {
  const { form, onSubmit, pending, formError } = useActionForm({
    schema: userPasswordSchema,
    action: setUserPasswordAction,
    defaultValues: { userId: user.id, password: "" },
    successMessage: "Password set.",
    onSuccess: onClose,
  });
  const { errors } = form.formState;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Set password for {user.name}</DialogTitle>
          <DialogDescription>
            They are signed out everywhere and sign in with the new password. Tell it to them in person.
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
                {pending ? "Saving…" : "Set password"}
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
  const [passwordFor, setPasswordFor] = useState<PlatformUserListItem | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Nothing here applies to oneself; the own password is changed on the Account page.
  const rowActions = (user: PlatformUserListItem): DataTableRowAction[] =>
    user.isSelf
      ? [{ label: "Change my password", href: "/account/password" }]
      : [
          { label: "Set password", onSelect: () => setPasswordFor(user) },
          {
            label: user.platformRole === "super_admin" ? "Remove super admin" : "Make super admin",
            onSelect: () => setChange({ kind: "role", user }),
          },
          {
            label: user.status === "active" ? "Disable" : "Enable",
            destructive: user.status === "active",
            onSelect: () => setChange({ kind: "status", user }),
          },
        ];

  const close = () => {
    setChange(null);
    setError(null);
  };

  const details = change ? describe(change) : null;

  const confirm = async () => {
    if (!details) return true;
    setError(null);
    const result = await details.run();
    if (!result.ok) {
      setError(result.error.message);
      toast.error(result.error.message);
      return false;
    }
    toast.success(details.done);
    return true;
  };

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
      {passwordFor ? <PasswordDialog user={passwordFor} onClose={() => setPasswordFor(null)} /> : null}
      <ConfirmDialog
        open={details !== null}
        onOpenChange={(open) => !open && close()}
        title={details?.title ?? "Confirm"}
        description={details?.description}
        confirmLabel={details?.label}
        destructive={details?.destructive}
        onConfirm={confirm}
      >
        <FormError message={error} />
      </ConfirmDialog>
    </>
  );
}
