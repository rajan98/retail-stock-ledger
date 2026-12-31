"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Controller, useWatch } from "react-hook-form";
import type { z } from "zod";
import { CheckboxField } from "@/components/shared/form/checkbox-field";
import { MoneyInput } from "@/components/shared/form/decimal-inputs";
import { FormError, FormField, TextAreaField, TextField } from "@/components/shared/form/form-fields";
import { OptionSelect } from "@/components/shared/form/option-select";
import { Button } from "@/components/ui/button";
import { FieldGroup, FieldLegend, FieldSet } from "@/components/ui/field";
import type { ActionResult } from "@/core/errors";
import { useActionForm } from "@/hooks/use-action-form";
import { useStoreContext } from "@/hooks/use-store-context";
import { updateCustomerAction, updateWalkInCustomerAction } from "../../customer-actions";
import type { Customer } from "../../queries/customers";
import { CUSTOMER_TYPE_LABELS, NAMED_CUSTOMER_TYPES } from "../../types";
import { customerSchema, customerUpdateSchema, walkInUpdateSchema } from "../../validators";
import { GstinStateFields } from "./gstin-state-fields";

type CustomerFormValues = z.input<typeof customerSchema> & { id?: string; version?: number; isActive?: boolean };
type WalkInValues = z.input<typeof walkInUpdateSchema>;

const TYPE_OPTIONS = NAMED_CUSTOMER_TYPES.map((type) => ({ value: type, label: CUSTOMER_TYPE_LABELS[type] }));

export type CustomerFormProps = {
  /** The `sales.customer_credit` entitlement. */
  creditAllowed: boolean;
  readOnly?: boolean;
} & (
  | {
      customer?: undefined;
      /** The customer list; the new customer opens below it. */
      listPath: string;
      onSubmit: (values: z.input<typeof customerSchema>) => Promise<ActionResult<{ id: string }>>;
    }
  | {
      customer: Customer;
      listPath?: undefined;
      onSubmit: (values: z.input<typeof customerUpdateSchema>) => Promise<ActionResult<unknown>>;
    }
);

function defaultValues(customer: Customer | undefined): CustomerFormValues {
  const type = customer?.customerType;
  const values: CustomerFormValues = {
    name: customer?.name ?? "",
    phone: customer?.phone ?? "",
    altPhone: customer?.altPhone ?? "",
    email: customer?.email ?? "",
    customerType: type && type !== "walk_in" ? type : "retail",
    gstin: customer?.gstin ?? "",
    stateCode: customer?.stateCode ?? "",
    address: customer?.address ?? "",
    creditEnabled: customer?.creditEnabled ?? false,
    creditLimit: customer?.creditLimit ?? "",
    notes: customer?.notes ?? "",
  };
  return customer ? { ...values, id: customer.id, version: customer.version, isActive: customer.isActive } : values;
}

/** Create or edit a named customer. */
export function CustomerForm(props: CustomerFormProps) {
  const { customer, creditAllowed, readOnly } = props;
  const router = useRouter();
  const { form, onSubmit, pending, formError } = useActionForm({
    schema: (customer ? customerUpdateSchema : customerSchema) as unknown as z.ZodType<unknown, CustomerFormValues>,
    action: (values: CustomerFormValues): Promise<ActionResult<unknown>> =>
      props.customer ? props.onSubmit(values as z.input<typeof customerUpdateSchema>) : props.onSubmit(values),
    defaultValues: defaultValues(customer),
    successMessage: customer ? "Customer saved." : "Customer created.",
    onSuccess: (data) => {
      if (!props.customer) router.push(`${props.listPath}/${(data as { id: string }).id}`);
    },
  });
  const { errors } = form.formState;
  const creditEnabled = useWatch({ control: form.control, name: "creditEnabled" });
  // Existing credit stays visible (to switch it off) when the feature is disabled.
  const showCredit = creditAllowed || Boolean(customer?.creditEnabled);

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="max-w-3xl">
      <fieldset disabled={readOnly}>
        <FieldGroup className="gap-8">
          <FormError message={formError} />

          <FieldSet>
            <FieldLegend>Customer</FieldLegend>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField id="customer-name" label="Name" error={errors.name} {...form.register("name")} />
              <Controller
                control={form.control}
                name="customerType"
                render={({ field }) => (
                  <FormField id="customer-type" label="Type" error={errors.customerType}>
                    <OptionSelect
                      id="customer-type"
                      value={field.value}
                      onChange={field.onChange}
                      options={TYPE_OPTIONS}
                      invalid={Boolean(errors.customerType)}
                    />
                  </FormField>
                )}
              />
              <TextField
                id="customer-phone"
                label="Phone"
                type="tel"
                error={errors.phone}
                {...form.register("phone")}
              />
              <TextField
                id="customer-alt-phone"
                label="Alternate phone"
                type="tel"
                error={errors.altPhone}
                {...form.register("altPhone")}
              />
              <TextField
                id="customer-email"
                label="Email"
                type="email"
                error={errors.email}
                {...form.register("email")}
              />
            </div>
            <TextAreaField id="customer-address" label="Address" error={errors.address} {...form.register("address")} />
          </FieldSet>

          <FieldSet>
            <FieldLegend>GST</FieldLegend>
            <div className="grid gap-4 sm:grid-cols-2">
              <GstinStateFields form={form} idPrefix="customer" />
            </div>
          </FieldSet>

          {showCredit ? (
            <FieldSet>
              <FieldLegend>Credit (khata)</FieldLegend>
              <CheckboxField id="customer-credit" label="Allow credit" control={form.control} name="creditEnabled" />
              {creditEnabled ? (
                <Controller
                  control={form.control}
                  name="creditLimit"
                  render={({ field }) => (
                    <FormField
                      id="customer-credit-limit"
                      label="Credit limit"
                      description="Leave blank for no limit."
                      error={errors.creditLimit}
                    >
                      <MoneyInput
                        id="customer-credit-limit"
                        aria-invalid={Boolean(errors.creditLimit)}
                        {...field}
                        value={field.value ?? ""}
                      />
                    </FormField>
                  )}
                />
              ) : null}
            </FieldSet>
          ) : null}

          <TextAreaField id="customer-notes" label="Notes" error={errors.notes} {...form.register("notes")} />
          {customer ? (
            <CheckboxField id="customer-active" label="Active" control={form.control} name="isActive" />
          ) : null}

          {readOnly ? null : (
            <div className="flex gap-2">
              <Button type="submit" disabled={pending}>
                {pending ? "Saving…" : customer ? "Save changes" : "Create customer"}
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

/** The walk-in customer: only its display name can change. */
function WalkInForm({
  customer,
  readOnly,
  onSubmit: save,
}: {
  customer: Customer;
  readOnly: boolean;
  onSubmit: (values: WalkInValues) => Promise<ActionResult<unknown>>;
}) {
  const { form, onSubmit, pending, formError } = useActionForm({
    schema: walkInUpdateSchema,
    action: save,
    defaultValues: { name: customer.name, version: customer.version },
    successMessage: "Customer saved.",
  });

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="max-w-md">
      <fieldset disabled={readOnly}>
        <FieldGroup>
          <FormError message={formError} />
          <TextField
            id="walk-in-name"
            label="Display name"
            description="Used for sales without a named customer. Credit is not possible."
            error={form.formState.errors.name}
            {...form.register("name")}
          />
          {readOnly ? null : (
            <div>
              <Button type="submit" disabled={pending}>
                {pending ? "Saving…" : "Save changes"}
              </Button>
            </div>
          )}
        </FieldGroup>
      </fieldset>
    </form>
  );
}

/** The Details tab of a customer; read-only without `customer.write`. Inside the tenant shell only. */
export function CustomerDetailsForm({ customer }: { customer: Customer }) {
  const { org, permissions, entitlements, readOnly } = useStoreContext();
  const locked = readOnly || !permissions.has("customer.write");
  const tenant = { orgSlug: org.slug };
  if (customer.isWalkIn) {
    return (
      <WalkInForm
        key={customer.version}
        customer={customer}
        readOnly={locked}
        onSubmit={(values) => updateWalkInCustomerAction(tenant, values)}
      />
    );
  }
  return (
    <CustomerForm
      // A saved or concurrently changed customer restarts the form from the stored values.
      key={customer.version}
      customer={customer}
      creditAllowed={entitlements["sales.customer_credit"]}
      readOnly={locked}
      onSubmit={(values) => updateCustomerAction(tenant, values)}
    />
  );
}
