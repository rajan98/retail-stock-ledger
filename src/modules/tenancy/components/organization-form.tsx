"use client";

import type { z } from "zod";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import type { ActionResult } from "@/core/errors";
import { useActionForm } from "@/hooks/use-action-form";
import type { Organization } from "../types";
import { organizationUpdateSchema } from "../validators";
import { FormError, TextAreaField, TextField } from "@/components/shared/form/form-fields";

export type OrganizationFormValues = z.input<typeof organizationUpdateSchema>;

export type OrganizationFormProps = {
  organization: Organization;
  onSubmit: (values: OrganizationFormValues) => Promise<ActionResult<unknown>>;
  /** Platform notes, for the super admin only. */
  showNotes?: boolean;
};

export function OrganizationForm({ organization, onSubmit, showNotes = false }: OrganizationFormProps) {
  const {
    form,
    onSubmit: submit,
    pending,
    formError,
  } = useActionForm({
    schema: organizationUpdateSchema,
    action: onSubmit,
    defaultValues: {
      name: organization.name,
      legalName: organization.legalName ?? "",
      gstin: organization.gstin ?? "",
      phone: organization.phone ?? "",
      email: organization.email ?? "",
      address: organization.address ?? "",
      ...(showNotes ? { notes: organization.notes ?? "" } : {}),
    },
    successMessage: "Organization saved.",
  });
  const { errors } = form.formState;

  return (
    <form method="post" onSubmit={submit} noValidate className="max-w-2xl">
      <FieldGroup>
        <FormError message={formError} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField id="org-name" label="Name" error={errors.name} {...form.register("name")} />
          <TextField id="org-legal-name" label="Legal name" error={errors.legalName} {...form.register("legalName")} />
          <TextField id="org-gstin" label="GSTIN" error={errors.gstin} maxLength={15} {...form.register("gstin")} />
          <TextField id="org-phone" label="Phone" type="tel" error={errors.phone} {...form.register("phone")} />
          <TextField id="org-email" label="Email" type="email" error={errors.email} {...form.register("email")} />
        </div>
        <TextAreaField id="org-address" label="Address" error={errors.address} {...form.register("address")} />
        {showNotes ? (
          <TextAreaField
            id="org-notes"
            label="Platform notes"
            description="Only the platform administrator sees these."
            error={errors.notes}
            {...form.register("notes")}
          />
        ) : null}
        <Button type="submit" disabled={pending} className="self-start">
          {pending ? "Saving…" : "Save organization"}
        </Button>
      </FieldGroup>
    </form>
  );
}
