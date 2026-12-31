"use client";

import { XIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useWatch } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import { DateInput } from "@/components/shared/form/decimal-inputs";
import { FormError, FormField, TextAreaField } from "@/components/shared/form/form-fields";
import { OptionSelect } from "@/components/shared/form/option-select";
import { ItemCombobox } from "@/components/shared/item-combobox";
import { Button } from "@/components/ui/button";
import { useActionForm } from "@/hooks/use-action-form";
import type { ItemSearchResult } from "@/modules/catalog/types";
import { createCountAction } from "../../count-actions";
import { searchItemsWithStockAction } from "../../stock-actions";
import type { CountScope } from "../../types";
import { countCreateSchema } from "../../validators";

type Values = z.input<typeof countCreateSchema>;

export type NewCountFormProps = {
  tenant: { orgSlug: string; storeCode: string };
  /** The counts list's path; the new count opens below it. */
  countsPath: string;
  today: string;
  categories: { value: string; label: string }[];
  brands: { value: string; label: string }[];
};

const SCOPE_OPTIONS: { value: CountScope; label: string }[] = [
  { value: "all", label: "All stock items" },
  { value: "category", label: "One category" },
  { value: "brand", label: "One brand" },
  { value: "custom", label: "Chosen items" },
];

/** Starts a stock count: date, scope and (for chosen items) an item picker. */
export function NewCountForm({ tenant, countsPath, today, categories, brands }: NewCountFormProps) {
  const router = useRouter();
  const [chosen, setChosen] = useState<ItemSearchResult[]>([]);
  const { form, onSubmit, pending, formError } = useActionForm<Values, { id: string }>({
    schema: countCreateSchema,
    action: (values) => createCountAction(tenant, values),
    defaultValues: { countDate: today, scope: "all", scopeRef: "", itemIds: [], notes: "" },
    successMessage: "Stock count started.",
    onSuccess: ({ id }) => router.push(`${countsPath}/${id}`),
  });
  const scope = useWatch({ control: form.control, name: "scope" });
  const errors = form.formState.errors;

  const setItems = (next: ItemSearchResult[]) => {
    setChosen(next);
    form.setValue(
      "itemIds",
      next.map((item) => item.id),
      { shouldValidate: form.formState.isSubmitted },
    );
  };

  const addItem = (item: ItemSearchResult) => {
    if (!item.trackStock) toast.error(`${item.name} does not track stock.`);
    else if (!chosen.some((c) => c.id === item.id)) setItems([...chosen, item]);
  };

  return (
    <form onSubmit={onSubmit} noValidate className="flex max-w-xl flex-col gap-4">
      <FormError message={formError} />
      <FormField id="countDate" label="Count date" error={errors.countDate}>
        <DateInput id="countDate" aria-invalid={Boolean(errors.countDate)} {...form.register("countDate")} />
      </FormField>
      <FormField id="scope" label="Items to count" error={errors.scope}>
        <Controller
          control={form.control}
          name="scope"
          render={({ field }) => (
            <OptionSelect
              id="scope"
              value={field.value}
              onChange={(value) => {
                field.onChange(value);
                form.setValue("scopeRef", "");
                form.clearErrors(["scopeRef", "itemIds"]);
              }}
              options={SCOPE_OPTIONS}
            />
          )}
        />
      </FormField>
      {scope === "category" || scope === "brand" ? (
        <FormField id="scopeRef" label={scope === "category" ? "Category" : "Brand"} error={errors.scopeRef}>
          <Controller
            control={form.control}
            name="scopeRef"
            render={({ field }) => (
              <OptionSelect
                id="scopeRef"
                value={field.value ?? ""}
                onChange={field.onChange}
                options={scope === "category" ? categories : brands}
                placeholder={`Choose a ${scope}`}
                invalid={Boolean(errors.scopeRef)}
              />
            )}
          />
        </FormField>
      ) : null}
      {scope === "custom" ? (
        <FormField
          id="items"
          label={`Chosen items (${chosen.length})`}
          error={errors.itemIds as { message?: string } | undefined}
        >
          <ItemCombobox
            search={(query) => searchItemsWithStockAction(tenant, { query })}
            onSelect={addItem}
            placeholder="Add an item…"
          />
          {chosen.length > 0 ? (
            <ul className="flex flex-col divide-y rounded-lg border">
              {chosen.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                  <span className="min-w-0 truncate">{item.name}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remove ${item.name}`}
                    onClick={() => setItems(chosen.filter((c) => c.id !== item.id))}
                  >
                    <XIcon />
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
        </FormField>
      ) : null}
      <TextAreaField id="notes" label="Notes" error={errors.notes} {...form.register("notes")} />
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Starting…" : "Start count"}
        </Button>
      </div>
    </form>
  );
}
