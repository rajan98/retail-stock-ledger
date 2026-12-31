"use client";

import { PlusIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { Controller, useFieldArray, useWatch } from "react-hook-form";
import type { z } from "zod";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DateInput, MoneyInput } from "@/components/shared/form/decimal-inputs";
import { FormError, FormField, TextField } from "@/components/shared/form/form-fields";
import { OptionSelect } from "@/components/shared/form/option-select";
import { CustomerCombobox, SupplierCombobox } from "@/components/shared/party-combobox";
import { Button } from "@/components/ui/button";
import { useActionForm } from "@/hooks/use-action-form";
import { useStoreContext } from "@/hooks/use-store-context";
import { searchCustomersAction } from "../../customer-actions";
import { saveOpeningBalancesAction } from "../../opening-balance-actions";
import { searchSuppliersAction } from "../../supplier-actions";
import type { CustomerOption, OpeningDirection, PartyType, SupplierOption } from "../../types";
import { openingBalancesSchema } from "../../validators";

type Values = z.input<typeof openingBalancesSchema>;
type Row = Values["rows"][number];

const PARTY_TYPE_OPTIONS = [
  { value: "supplier", label: "Supplier" },
  { value: "customer", label: "Customer" },
];

/** The directions valid for each party type; the first is the default. */
const DIRECTION_OPTIONS: Record<PartyType, { value: OpeningDirection; label: string }[]> = {
  supplier: [
    { value: "payable", label: "We owe them" },
    { value: "advance", label: "Advance we paid" },
  ],
  customer: [
    { value: "receivable", label: "They owe us" },
    { value: "advance", label: "Advance they paid" },
  ],
};

const blankRow = (partyType: PartyType, asOfDate: string): Row => ({
  partyType,
  partyId: "",
  asOfDate,
  direction: DIRECTION_OPTIONS[partyType][0]!.value,
  amount: "",
  notes: "",
});

export type OpeningBalanceFormProps = {
  tenant: { orgSlug: string; storeCode: string };
  /** Today in the store's time zone. */
  today: string;
};

/** A grid of opening balances, posted together. */
export function OpeningBalanceForm({ tenant, today }: OpeningBalanceFormProps) {
  const { readOnly } = useStoreContext();
  /** The chosen parties by field id, for the closed pickers. */
  const [parties, setParties] = useState<Record<string, SupplierOption | CustomerOption>>({});
  const { form, onSubmit, pending, formError } = useActionForm({
    schema: openingBalancesSchema,
    action: (values: Values) => saveOpeningBalancesAction(tenant, values),
    defaultValues: { rows: [blankRow("supplier", today)] },
    successMessage: "Opening balances posted.",
    onSuccess: () => {
      form.reset({ rows: [blankRow("supplier", today)] });
      setParties({});
    },
  });
  const { fields, append, remove } = useFieldArray({ control: form.control, name: "rows" });
  const rows = useWatch({ control: form.control, name: "rows" });
  const errors = form.formState.errors.rows;
  const org = { orgSlug: tenant.orgSlug };

  const searchCustomers = async (query: string) => {
    const result = await searchCustomersAction(org, { query });
    // The walk-in customer has no account.
    return result.ok ? { ...result, data: result.data.filter((c) => !c.isWalkIn) } : result;
  };

  const changeType = (index: number, id: string, partyType: PartyType) => {
    form.setValue(`rows.${index}.partyType`, partyType);
    form.setValue(`rows.${index}.partyId`, "");
    form.setValue(`rows.${index}.direction`, DIRECTION_OPTIONS[partyType][0]!.value);
    setParties((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== id)));
  };

  const addRow = () => {
    const last = rows.at(-1);
    append(blankRow(last?.partyType ?? "supplier", last?.asOfDate ?? today));
  };

  return (
    <form method="post" noValidate onSubmit={(event) => event.preventDefault()} className="flex flex-col gap-3">
      <FormError message={formError} />
      <fieldset disabled={readOnly || pending} className="flex flex-col gap-3">
        <ol className="flex flex-col gap-3">
          {fields.map((field, index) => {
            const partyType = rows[index]?.partyType ?? field.partyType;
            const rowErrors = errors?.[index];
            const prefix = `opening-${field.id}`;
            const party = parties[field.id] ?? null;
            const choose = (chosen: SupplierOption | CustomerOption) => {
              setParties((current) => ({ ...current, [field.id]: chosen }));
              form.setValue(`rows.${index}.partyId`, chosen.id, { shouldValidate: form.formState.isSubmitted });
            };
            return (
              <li key={field.id} className="rounded-lg border p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">Row {index + 1}</span>
                  {fields.length > 1 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove row ${index + 1}`}
                      onClick={() => remove(index)}
                    >
                      <XIcon />
                    </Button>
                  ) : null}
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <FormField id={`${prefix}-type`} label="Party type" error={rowErrors?.partyType}>
                    <OptionSelect
                      id={`${prefix}-type`}
                      value={partyType}
                      onChange={(value) => changeType(index, field.id, value as PartyType)}
                      options={PARTY_TYPE_OPTIONS}
                    />
                  </FormField>
                  <FormField
                    id={`${prefix}-party`}
                    label={partyType === "supplier" ? "Supplier" : "Customer"}
                    error={rowErrors?.partyId}
                  >
                    {partyType === "supplier" ? (
                      <SupplierCombobox
                        id={`${prefix}-party`}
                        search={(query) => searchSuppliersAction(org, { query })}
                        value={party as SupplierOption | null}
                        onSelect={choose}
                        invalid={Boolean(rowErrors?.partyId)}
                        placeholder="Choose a supplier…"
                      />
                    ) : (
                      <CustomerCombobox
                        id={`${prefix}-party`}
                        search={searchCustomers}
                        value={party as CustomerOption | null}
                        onSelect={choose}
                        invalid={Boolean(rowErrors?.partyId)}
                        placeholder="Choose a customer…"
                      />
                    )}
                  </FormField>
                  <FormField id={`${prefix}-direction`} label="Balance" error={rowErrors?.direction}>
                    <Controller
                      control={form.control}
                      name={`rows.${index}.direction`}
                      render={({ field: input }) => (
                        <OptionSelect
                          id={`${prefix}-direction`}
                          value={input.value}
                          onChange={input.onChange}
                          options={DIRECTION_OPTIONS[partyType]}
                          invalid={Boolean(rowErrors?.direction)}
                        />
                      )}
                    />
                  </FormField>
                  <FormField id={`${prefix}-amount`} label="Amount (₹)" error={rowErrors?.amount}>
                    <Controller
                      control={form.control}
                      name={`rows.${index}.amount`}
                      render={({ field: input }) => (
                        <MoneyInput id={`${prefix}-amount`} aria-invalid={Boolean(rowErrors?.amount)} {...input} />
                      )}
                    />
                  </FormField>
                  <FormField id={`${prefix}-date`} label="As of date" error={rowErrors?.asOfDate}>
                    <DateInput
                      id={`${prefix}-date`}
                      aria-invalid={Boolean(rowErrors?.asOfDate)}
                      {...form.register(`rows.${index}.asOfDate`)}
                    />
                  </FormField>
                  <TextField
                    id={`${prefix}-notes`}
                    label="Notes"
                    maxLength={500}
                    error={rowErrors?.notes}
                    {...form.register(`rows.${index}.notes`)}
                  />
                </div>
              </li>
            );
          })}
        </ol>
        <div className="flex flex-wrap justify-between gap-2">
          <Button type="button" variant="outline" onClick={addRow}>
            <PlusIcon aria-hidden />
            Add row
          </Button>
          <ConfirmDialog
            title={fields.length === 1 ? "Post this opening balance?" : `Post ${fields.length} opening balances?`}
            description="This changes the party balances. A posted balance cannot be edited, only cancelled."
            confirmLabel="Post"
            trigger={<Button type="button">{pending ? "Posting…" : "Post opening balances"}</Button>}
            onConfirm={() => onSubmit()}
          />
        </div>
      </fieldset>
    </form>
  );
}
