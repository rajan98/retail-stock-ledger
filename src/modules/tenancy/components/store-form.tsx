"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Controller, useWatch } from "react-hook-form";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ActionResult } from "@/core/errors";
import { GST_REGISTRATION_TYPES } from "@/core/tenancy/types";
import { useActionForm } from "@/hooks/use-action-form";
import { GST_TYPE_LABELS, GST_STATES, type Store } from "../types";
import { stateWithoutGstin, storeCreateSchema, storeUpdateSchema } from "../validators";
import { FormError, TextAreaField, TextField } from "@/components/shared/form/form-fields";

export type StoreCreateValues = z.input<typeof storeCreateSchema>;
export type StoreUpdateValues = z.input<typeof storeUpdateSchema>;

export type StoreFormProps = {
  /** Where to go after saving or cancelling, usually the store list. */
  doneHref: string;
} & (
  | { store?: undefined; onSubmit: (values: StoreCreateValues) => Promise<ActionResult<unknown>> }
  | { store: Store; onSubmit: (values: StoreUpdateValues) => Promise<ActionResult<unknown>> }
);

const STATE_OPTIONS = Object.entries(GST_STATES).sort(([a], [b]) => a.localeCompare(b));

function defaultValues(store: Store | undefined): StoreCreateValues {
  return {
    code: store?.code ?? "",
    name: store?.name ?? "",
    legalName: store?.legalName ?? "",
    gstRegistrationType: store?.gstRegistrationType ?? "unregistered",
    gstin: store?.gstin ?? "",
    stateCode: store?.stateCode ?? "",
    addressLine1: store?.addressLine1 ?? "",
    addressLine2: store?.addressLine2 ?? "",
    city: store?.city ?? "",
    pincode: store?.pincode ?? "",
    phone: store?.phone ?? "",
    email: store?.email ?? "",
    timezone: store?.timezone ?? "Asia/Kolkata",
    docPrefix: store?.docPrefix ?? "",
    invoiceFooter: store?.invoiceFooter ?? "",
    bankDetails: store?.bankDetails ?? "",
    upiId: store?.upiId ?? "",
  };
}

/** Create or edit a store. The server action is passed in, so the platform console can reuse the form. */
export function StoreForm(props: StoreFormProps) {
  const router = useRouter();
  const { form, onSubmit, pending, formError } = useActionForm({
    schema: storeCreateSchema,
    action: (values: StoreCreateValues) =>
      props.store ? props.onSubmit({ ...values, storeId: props.store.id }) : props.onSubmit(values),
    defaultValues: defaultValues(props.store),
    successMessage: props.store ? "Store saved." : "Store created.",
    onSuccess: () => router.push(props.doneHref),
  });
  const { errors } = form.formState;
  const gstType = useWatch({ control: form.control, name: "gstRegistrationType" });
  const registered = gstType !== "unregistered";

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="max-w-3xl">
      <FieldGroup className="gap-8">
        <FormError message={formError} />

        <FieldSet>
          <FieldLegend>Store</FieldLegend>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField id="store-name" label="Store name" error={errors.name} {...form.register("name")} />
            <TextField
              id="store-code"
              label="Store code"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={32}
              description={
                props.store
                  ? "Used in web addresses. Changing it breaks saved links."
                  : "Used in web addresses, e.g. main-road."
              }
              error={errors.code}
              {...form.register("code")}
            />
            <TextField
              id="store-legal-name"
              label="Legal name"
              error={errors.legalName}
              {...form.register("legalName")}
            />
            <TextField
              id="store-doc-prefix"
              label="Document prefix"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={6}
              description="1 to 6 letters or numbers, used in bill numbers."
              error={errors.docPrefix}
              {...form.register("docPrefix")}
            />
            <TextField
              id="store-timezone"
              label="Time zone"
              spellCheck={false}
              error={errors.timezone}
              {...form.register("timezone")}
            />
          </div>
        </FieldSet>

        <FieldSet>
          <FieldLegend>GST</FieldLegend>
          <Controller
            control={form.control}
            name="gstRegistrationType"
            render={({ field }) => (
              <RadioGroup
                aria-label="GST registration type"
                value={field.value}
                onValueChange={(value) => {
                  field.onChange(value);
                  if (value !== "unregistered") return;
                  const { gstin, stateCode } = form.getValues();
                  form.setValue("stateCode", stateWithoutGstin(gstin, stateCode));
                  form.setValue("gstin", "");
                  form.clearErrors(["gstin", "stateCode"]);
                }}
                className="flex flex-wrap gap-4"
              >
                {GST_REGISTRATION_TYPES.map((type) => (
                  <Field key={type} orientation="horizontal" className="w-auto">
                    <RadioGroupItem id={`store-gst-${type}`} value={type} />
                    <FieldLabel htmlFor={`store-gst-${type}`}>{GST_TYPE_LABELS[type]}</FieldLabel>
                  </Field>
                ))}
              </RadioGroup>
            )}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            {registered ? (
              <TextField
                id="store-gstin"
                label="GSTIN"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={15}
                required
                error={errors.gstin}
                {...form.register("gstin", {
                  // The first two digits of a GSTIN are the state code.
                  onChange: (event) => {
                    const code = String(event.target.value).slice(0, 2);
                    if (code.length === 2 && Object.hasOwn(GST_STATES, code)) form.setValue("stateCode", code);
                  },
                })}
              />
            ) : null}
            {/* Every store may have a state: purchases need it even without a GSTIN. */}
            <Controller
              control={form.control}
              name="stateCode"
              render={({ field }) => (
                <Field data-invalid={Boolean(errors.stateCode)}>
                  <FieldLabel htmlFor="store-state">State</FieldLabel>
                  <Select value={field.value ?? ""} onValueChange={field.onChange}>
                    <SelectTrigger id="store-state" aria-invalid={Boolean(errors.stateCode)} className="w-full">
                      <SelectValue placeholder={registered ? "From the GSTIN" : "Choose a state"} />
                    </SelectTrigger>
                    <SelectContent>
                      {STATE_OPTIONS.map(([code, name]) => (
                        <SelectItem key={code} value={code}>
                          {code} · {name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldError errors={[errors.stateCode]} />
                </Field>
              )}
            />
          </div>
          {registered ? null : <p className="text-sm text-muted-foreground">Sales from this store carry no GST.</p>}
        </FieldSet>

        <FieldSet>
          <FieldLegend>Address and contact</FieldLegend>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              id="store-address1"
              label="Address line 1"
              error={errors.addressLine1}
              {...form.register("addressLine1")}
            />
            <TextField
              id="store-address2"
              label="Address line 2"
              error={errors.addressLine2}
              {...form.register("addressLine2")}
            />
            <TextField id="store-city" label="City" error={errors.city} {...form.register("city")} />
            <TextField
              id="store-pincode"
              label="PIN code"
              inputMode="numeric"
              maxLength={6}
              error={errors.pincode}
              {...form.register("pincode")}
            />
            <TextField id="store-phone" label="Phone" type="tel" error={errors.phone} {...form.register("phone")} />
            <TextField id="store-email" label="Email" type="email" error={errors.email} {...form.register("email")} />
          </div>
        </FieldSet>

        <FieldSet>
          <FieldLegend>Invoices and payments</FieldLegend>
          <TextAreaField
            id="store-footer"
            label="Invoice footer"
            error={errors.invoiceFooter}
            {...form.register("invoiceFooter")}
          />
          <TextAreaField
            id="store-bank"
            label="Bank details"
            error={errors.bankDetails}
            {...form.register("bankDetails")}
          />
          <TextField
            id="store-upi"
            label="UPI id"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="name@bank"
            error={errors.upiId}
            {...form.register("upiId")}
          />
        </FieldSet>

        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : props.store ? "Save store" : "Create store"}
          </Button>
          <Button variant="outline" asChild>
            <Link href={props.doneHref}>Cancel</Link>
          </Button>
        </div>
      </FieldGroup>
    </form>
  );
}
