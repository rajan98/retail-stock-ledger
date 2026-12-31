"use client";

import type { z } from "zod";
import { QtyInput, RateInput } from "@/components/shared/form/decimal-inputs";
import { FormError, FormField, TextField } from "@/components/shared/form/form-fields";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import type { ActionResult } from "@/core/errors";
import { useActionForm } from "@/hooks/use-action-form";
import { storeItemSchema } from "../../validators";
import { CheckboxField } from "@/components/shared/form/checkbox-field";
import { decimalText } from "./format";

export type StorePricingValues = z.input<typeof storeItemSchema>;

export type StorePricingFormProps = {
  itemId: string;
  /** The saved settings of this store, if any. */
  storeItem: {
    version: number;
    sellingPrice: string | null;
    priceIncludesTax: boolean;
    minSellingPrice: string | null;
    reorderLevel: string | null;
    reorderQty: string | null;
    rackLocation: string | null;
    isListed: boolean;
  } | null;
  defaultPriceIncludesTax: boolean;
  onSubmit: (values: StorePricingValues) => Promise<ActionResult<unknown>>;
};

/** Selling price and stock settings of an item in the current store (the Pricing tab). */
export function StorePricingForm({
  itemId,
  storeItem,
  defaultPriceIncludesTax,
  onSubmit: save,
}: StorePricingFormProps) {
  const { form, onSubmit, pending, formError } = useActionForm({
    schema: storeItemSchema,
    action: save,
    defaultValues: {
      itemId,
      version: storeItem?.version ?? 0,
      sellingPrice: decimalText(storeItem?.sellingPrice),
      priceIncludesTax: storeItem?.priceIncludesTax ?? defaultPriceIncludesTax,
      minSellingPrice: decimalText(storeItem?.minSellingPrice),
      reorderLevel: decimalText(storeItem?.reorderLevel),
      reorderQty: decimalText(storeItem?.reorderQty),
      rackLocation: storeItem?.rackLocation ?? "",
      isListed: storeItem?.isListed ?? true,
    },
    successMessage: "Pricing saved.",
  });
  const { errors } = form.formState;

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="max-w-3xl">
      <FieldGroup>
        <FormError message={formError} />
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField id="pricing-selling" label="Selling price (₹)" error={errors.sellingPrice}>
            <RateInput
              id="pricing-selling"
              aria-invalid={Boolean(errors.sellingPrice)}
              {...form.register("sellingPrice")}
            />
          </FormField>
          <FormField id="pricing-min" label="Minimum selling price (₹)" error={errors.minSellingPrice}>
            <RateInput
              id="pricing-min"
              aria-invalid={Boolean(errors.minSellingPrice)}
              {...form.register("minSellingPrice")}
            />
          </FormField>
          <FormField id="pricing-reorder-level" label="Reorder level" error={errors.reorderLevel}>
            <QtyInput
              id="pricing-reorder-level"
              aria-invalid={Boolean(errors.reorderLevel)}
              {...form.register("reorderLevel")}
            />
          </FormField>
          <FormField id="pricing-reorder-qty" label="Reorder quantity" error={errors.reorderQty}>
            <QtyInput
              id="pricing-reorder-qty"
              aria-invalid={Boolean(errors.reorderQty)}
              {...form.register("reorderQty")}
            />
          </FormField>
          <TextField
            id="pricing-rack"
            label="Rack location"
            maxLength={40}
            error={errors.rackLocation}
            {...form.register("rackLocation")}
          />
        </div>
        <CheckboxField
          id="pricing-includes-tax"
          label="Price includes GST"
          control={form.control}
          name="priceIncludesTax"
        />
        <CheckboxField id="pricing-listed" label="Sold in this store" control={form.control} name="isListed" />
        <div>
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : "Save pricing"}
          </Button>
        </div>
      </FieldGroup>
    </form>
  );
}
