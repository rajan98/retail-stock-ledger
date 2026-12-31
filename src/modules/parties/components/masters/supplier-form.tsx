"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { z } from "zod";
import { CheckboxField } from "@/components/shared/form/checkbox-field";
import { FormError, TextAreaField, TextField } from "@/components/shared/form/form-fields";
import { Button } from "@/components/ui/button";
import { FieldGroup, FieldLegend, FieldSet } from "@/components/ui/field";
import type { ActionResult } from "@/core/errors";
import { useActionForm } from "@/hooks/use-action-form";
import { useStoreContext } from "@/hooks/use-store-context";
import type { Supplier } from "../../queries/suppliers";
import { updateSupplierAction } from "../../supplier-actions";
import { supplierSchema, supplierUpdateSchema } from "../../validators";
import { GstinStateFields } from "./gstin-state-fields";

type SupplierFormValues = z.input<typeof supplierSchema> & { id?: string; version?: number; isActive?: boolean };

export type SupplierFormProps = { readOnly?: boolean } & (
  | {
      supplier?: undefined;
      /** The supplier list; the new supplier opens below it. */
      listPath: string;
      onSubmit: (values: z.input<typeof supplierSchema>) => Promise<ActionResult<{ id: string }>>;
    }
  | {
      supplier: Supplier;
      listPath?: undefined;
      onSubmit: (values: z.input<typeof supplierUpdateSchema>) => Promise<ActionResult<unknown>>;
    }
);

function defaultValues(supplier: Supplier | undefined): SupplierFormValues {
  const values = {
    name: supplier?.name ?? "",
    contactPerson: supplier?.contactPerson ?? "",
    phone: supplier?.phone ?? "",
    altPhone: supplier?.altPhone ?? "",
    email: supplier?.email ?? "",
    gstin: supplier?.gstin ?? "",
    pan: supplier?.pan ?? "",
    stateCode: supplier?.stateCode ?? "",
    address: supplier?.address ?? "",
    paymentTermsDays: supplier?.paymentTermsDays?.toString() ?? "",
    leadTimeDays: supplier?.leadTimeDays?.toString() ?? "",
    notes: supplier?.notes ?? "",
  };
  return supplier ? { ...values, id: supplier.id, version: supplier.version, isActive: supplier.isActive } : values;
}

/** Create or edit a supplier. */
export function SupplierForm(props: SupplierFormProps) {
  const { supplier, readOnly } = props;
  const router = useRouter();
  const { form, onSubmit, pending, formError } = useActionForm({
    schema: (supplier ? supplierUpdateSchema : supplierSchema) as unknown as z.ZodType<unknown, SupplierFormValues>,
    action: (values: SupplierFormValues): Promise<ActionResult<unknown>> =>
      props.supplier ? props.onSubmit(values as z.input<typeof supplierUpdateSchema>) : props.onSubmit(values),
    defaultValues: defaultValues(supplier),
    successMessage: supplier ? "Supplier saved." : "Supplier created.",
    onSuccess: (data) => {
      if (!props.supplier) router.push(`${props.listPath}/${(data as { id: string }).id}`);
    },
  });
  const { errors } = form.formState;

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="max-w-3xl">
      <fieldset disabled={readOnly}>
        <FieldGroup className="gap-8">
          <FormError message={formError} />

          <FieldSet>
            <FieldLegend>Supplier</FieldLegend>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField id="supplier-name" label="Name" error={errors.name} {...form.register("name")} />
              <TextField
                id="supplier-contact"
                label="Contact person"
                error={errors.contactPerson}
                {...form.register("contactPerson")}
              />
              <TextField
                id="supplier-phone"
                label="Phone"
                type="tel"
                error={errors.phone}
                {...form.register("phone")}
              />
              <TextField
                id="supplier-alt-phone"
                label="Alternate phone"
                type="tel"
                error={errors.altPhone}
                {...form.register("altPhone")}
              />
              <TextField
                id="supplier-email"
                label="Email"
                type="email"
                error={errors.email}
                {...form.register("email")}
              />
            </div>
            <TextAreaField id="supplier-address" label="Address" error={errors.address} {...form.register("address")} />
          </FieldSet>

          <FieldSet>
            <FieldLegend>Tax and terms</FieldLegend>
            <div className="grid gap-4 sm:grid-cols-2">
              <GstinStateFields form={form} idPrefix="supplier" />
              <TextField
                id="supplier-pan"
                label="PAN"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={10}
                error={errors.pan}
                {...form.register("pan")}
              />
              <TextField
                id="supplier-terms"
                label="Payment terms (days)"
                inputMode="numeric"
                description="Sets the due date of bills."
                error={errors.paymentTermsDays}
                {...form.register("paymentTermsDays")}
              />
              <TextField
                id="supplier-lead-time"
                label="Lead time (days)"
                inputMode="numeric"
                description="Used for reorder suggestions."
                error={errors.leadTimeDays}
                {...form.register("leadTimeDays")}
              />
            </div>
            <TextAreaField id="supplier-notes" label="Notes" error={errors.notes} {...form.register("notes")} />
            {supplier ? (
              <CheckboxField id="supplier-active" label="Active" control={form.control} name="isActive" />
            ) : null}
          </FieldSet>

          {readOnly ? null : (
            <div className="flex gap-2">
              <Button type="submit" disabled={pending}>
                {pending ? "Saving…" : supplier ? "Save changes" : "Create supplier"}
              </Button>
              {props.listPath ? (
                <Button variant="outline" asChild>
                  <Link href={props.listPath}>Cancel</Link>
                </Button>
              ) : null}
            </div>
          )}
        </FieldGroup>
      </fieldset>
    </form>
  );
}

/** The Details tab of a supplier; read-only without `supplier.write`. Inside the tenant shell only. */
export function SupplierDetailsForm({ supplier }: { supplier: Supplier }) {
  const { org, permissions, readOnly } = useStoreContext();
  return (
    <SupplierForm
      // A saved or concurrently changed supplier restarts the form from the stored values.
      key={supplier.version}
      supplier={supplier}
      readOnly={readOnly || !permissions.has("supplier.write")}
      onSubmit={(values) => updateSupplierAction({ orgSlug: org.slug }, values)}
    />
  );
}
