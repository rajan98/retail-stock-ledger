"use client";

import { Controller, type FieldValues, type Path, type PathValue, type UseFormReturn } from "react-hook-form";
import { FormField, TextField } from "@/components/shared/form/form-fields";
import { OptionSelect } from "@/components/shared/form/option-select";
import { GST_STATES } from "@/core/tenancy/types";

const STATE_OPTIONS = Object.entries(GST_STATES)
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([value, name]) => ({ value, label: `${value} · ${name}` }));

/** GSTIN and state of a supplier or customer form; a typed GSTIN fills in its state. */
export function GstinStateFields<T extends FieldValues>({
  form,
  idPrefix,
}: {
  form: UseFormReturn<T>;
  idPrefix: string;
}) {
  const gstinName = "gstin" as Path<T>;
  const stateName = "stateCode" as Path<T>;
  const gstinError = form.getFieldState(gstinName, form.formState).error;

  return (
    <>
      <TextField
        id={`${idPrefix}-gstin`}
        label="GSTIN"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={15}
        error={gstinError}
        {...form.register(gstinName, {
          onChange: (event: { target: { value: string } }) => {
            const code = event.target.value.trim().slice(0, 2);
            if (code in GST_STATES) form.setValue(stateName, code as PathValue<T, Path<T>>);
          },
        })}
      />
      <Controller
        control={form.control}
        name={stateName}
        render={({ field, fieldState }) => (
          <FormField id={`${idPrefix}-state`} label="State" error={fieldState.error}>
            <OptionSelect
              id={`${idPrefix}-state`}
              value={field.value ?? ""}
              onChange={field.onChange}
              options={STATE_OPTIONS}
              noneLabel="Not set"
              invalid={Boolean(fieldState.error)}
            />
          </FormField>
        )}
      />
    </>
  );
}
