"use client";

import { useState, type ReactNode } from "react";
import { useWatch } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import { MIN_PASSWORD_LENGTH } from "@/core/auth/password";
import type { ActionResult } from "@/core/errors";
import type { OrgRole } from "@/core/tenancy/types";
import { useActionForm } from "@/hooks/use-action-form";
import type { MemberListItem } from "../types";
import { memberCreateSchema, memberPasswordSchema, memberUpdateSchema } from "../validators";
import { FormError, TextField } from "@/components/shared/form/form-fields";
import { MemberAccessFields, type AccessValue, type MemberStoreOption } from "./member-access-fields";

export type MemberCreateValues = z.input<typeof memberCreateSchema>;
export type MemberUpdateValues = z.input<typeof memberUpdateSchema>;
export type MemberPasswordValues = z.input<typeof memberPasswordSchema>;

/** Mount only while open, so every opening starts with a fresh form. */
function MemberDialog({
  title,
  description,
  onClose,
  children,
}: {
  title: string;
  description?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="max-h-[90dvh] overflow-y-auto sm:max-w-md"
        {...(description ? {} : { "aria-describedby": undefined })}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

function Buttons({ pending, label, onClose }: { pending: boolean; label: string; onClose: () => void }) {
  return (
    <DialogFooter>
      <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
        Cancel
      </Button>
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : label}
      </Button>
    </DialogFooter>
  );
}

export function AddMemberDialog({
  stores,
  actorRole,
  onCreate,
  onClose,
}: {
  stores: MemberStoreOption[];
  actorRole: OrgRole | null;
  onCreate: (values: MemberCreateValues) => Promise<ActionResult<{ existingAccount: boolean }>>;
  onClose: () => void;
}) {
  // Email of an account that already existed, shown as the result.
  const [existing, setExisting] = useState<string | null>(null);
  const { form, onSubmit, pending, formError } = useActionForm({
    schema: memberCreateSchema,
    action: onCreate,
    defaultValues: {
      name: "",
      email: "",
      password: "",
      role: "cashier",
      allStores: false,
      storeIds: stores.length === 1 ? [stores[0]!.id] : [],
    },
    onSuccess: ({ existingAccount }) => {
      if (existingAccount) {
        setExisting(form.getValues("email").trim().toLowerCase());
        return;
      }
      toast.success("User added.");
      onClose();
    },
  });
  const { errors, isSubmitted } = form.formState;
  const [role, allStores, storeIds] = useWatch({ control: form.control, name: ["role", "allStores", "storeIds"] });

  const setAccess = (next: AccessValue) => {
    const options = { shouldValidate: isSubmitted };
    form.setValue("role", next.role, options);
    form.setValue("allStores", next.allStores, options);
    form.setValue("storeIds", next.storeIds, options);
  };

  if (existing) {
    return (
      <MemberDialog title="User added" onClose={onClose}>
        <Alert>
          <AlertDescription>
            {existing} already had an account, so only the membership was added. Their name and password are unchanged.
          </AlertDescription>
        </Alert>
        <DialogFooter>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </MemberDialog>
    );
  }

  return (
    <MemberDialog
      title="Add user"
      description="If the email already has an account, only the membership is added and its name and password stay unchanged."
      onClose={onClose}
    >
      <form method="post" onSubmit={onSubmit} noValidate>
        <FieldGroup>
          <FormError message={formError} />
          <TextField id="add-name" label="Name" autoComplete="off" error={errors.name} {...form.register("name")} />
          <TextField
            id="add-email"
            label="Email"
            type="email"
            autoComplete="off"
            error={errors.email}
            {...form.register("email")}
          />
          <TextField
            id="add-password"
            label="Password"
            type="password"
            autoComplete="new-password"
            description={`At least ${MIN_PASSWORD_LENGTH} characters. Leave empty for an existing account.`}
            error={errors.password}
            {...form.register("password")}
          />
          <MemberAccessFields
            idPrefix="add"
            value={{ role, allStores, storeIds: storeIds ?? [] }}
            onChange={setAccess}
            actorRole={actorRole}
            stores={stores}
            errors={{ role: errors.role?.message, storeIds: errors.storeIds?.message }}
          />
          <Buttons pending={pending} label="Add user" onClose={onClose} />
        </FieldGroup>
      </form>
    </MemberDialog>
  );
}

export function EditMemberDialog({
  member,
  stores,
  actorRole,
  onUpdate,
  onClose,
}: {
  member: MemberListItem;
  stores: MemberStoreOption[];
  actorRole: OrgRole | null;
  onUpdate: (values: MemberUpdateValues) => Promise<ActionResult<unknown>>;
  onClose: () => void;
}) {
  const { form, onSubmit, pending, formError } = useActionForm({
    schema: memberUpdateSchema,
    action: onUpdate,
    defaultValues: {
      membershipId: member.membershipId,
      role: member.role,
      allStores: member.allStores,
      storeIds: member.stores.map((store) => store.id),
    },
    successMessage: "Access updated.",
    onSuccess: onClose,
  });
  const { errors, isSubmitted } = form.formState;
  const [role, allStores, storeIds] = useWatch({ control: form.control, name: ["role", "allStores", "storeIds"] });

  const setAccess = (next: AccessValue) => {
    const options = { shouldValidate: isSubmitted };
    form.setValue("role", next.role, options);
    form.setValue("allStores", next.allStores, options);
    form.setValue("storeIds", next.storeIds, options);
  };

  return (
    <MemberDialog title={`Access of ${member.name}`} description={member.email} onClose={onClose}>
      <form method="post" onSubmit={onSubmit} noValidate>
        <FieldGroup>
          <FormError message={formError} />
          <MemberAccessFields
            idPrefix="edit"
            value={{ role, allStores, storeIds: storeIds ?? [] }}
            onChange={setAccess}
            actorRole={actorRole}
            stores={stores}
            errors={{ role: errors.role?.message, storeIds: errors.storeIds?.message }}
          />
          <Buttons pending={pending} label="Save access" onClose={onClose} />
        </FieldGroup>
      </form>
    </MemberDialog>
  );
}

export function SetPasswordDialog({
  member,
  onSetPassword,
  onClose,
}: {
  member: MemberListItem;
  onSetPassword: (values: MemberPasswordValues) => Promise<ActionResult<unknown>>;
  onClose: () => void;
}) {
  const { form, onSubmit, pending, formError } = useActionForm({
    schema: memberPasswordSchema,
    action: onSetPassword,
    defaultValues: { membershipId: member.membershipId, password: "" },
    successMessage: "Password set.",
    onSuccess: onClose,
  });
  const { errors } = form.formState;

  return (
    <MemberDialog
      title={`Set password for ${member.name}`}
      description="They are signed out everywhere and sign in with the new password. Tell it to them in person."
      onClose={onClose}
    >
      <form method="post" onSubmit={onSubmit} noValidate>
        <FieldGroup>
          <FormError message={formError} />
          <TextField
            id="set-password"
            label="New password"
            type="password"
            autoComplete="new-password"
            description={`At least ${MIN_PASSWORD_LENGTH} characters.`}
            error={errors.password}
            {...form.register("password")}
          />
          <Buttons pending={pending} label="Set password" onClose={onClose} />
        </FieldGroup>
      </form>
    </MemberDialog>
  );
}
