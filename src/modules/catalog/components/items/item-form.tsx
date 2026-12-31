"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Controller, useWatch } from "react-hook-form";
import type { z } from "zod";
import { MoneyInput, PercentInput, QtyInput } from "@/components/shared/form/decimal-inputs";
import { FormError, FormField, TextAreaField, TextField } from "@/components/shared/form/form-fields";
import { OptionSelect } from "@/components/shared/form/option-select";
import { Button } from "@/components/ui/button";
import { FieldGroup, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { ActionResult } from "@/core/errors";
import type { CatalogColumn } from "@/core/settings/store-profile";
import { useActionForm } from "@/hooks/use-action-form";
import { buildItemDisplayName } from "../../naming";
import type { ItemDetail } from "../../queries/items";
import {
  DEFAULT_GST_RATE,
  type BrandOption,
  type CategoryOption,
  type ItemGroupOption,
  type UnitOption,
} from "../../types";
import { itemCreateSchema } from "../../validators";
import { CheckboxField } from "@/components/shared/form/checkbox-field";
import { decimalText } from "./format";

export type ItemCreateValues = z.input<typeof itemCreateSchema>;
export type ItemUpdateValues = ItemCreateValues & { id: string; version: number };

export type ItemFormOptions = {
  brands: BrandOption[];
  categories: CategoryOption[];
  groups: ItemGroupOption[];
  units: UnitOption[];
};

export type ItemFormProps = {
  options: ItemFormOptions;
  /** Field labels of the store profile. */
  labels: Record<CatalogColumn, string>;
  /** The item list; a new item opens below it. */
  itemsPath: string;
} & (
  | { item?: undefined; onSubmit: (values: ItemCreateValues) => Promise<ActionResult<{ itemId: string }>> }
  | { item: ItemDetail; onSubmit: (values: ItemUpdateValues) => Promise<ActionResult<unknown>> }
);

function defaultValues(item: ItemDetail | undefined): ItemCreateValues {
  return {
    sku: item?.sku ?? "",
    name: item?.name ?? "",
    brandId: item?.brandId ?? "",
    categoryId: item?.categoryId ?? "",
    itemGroupId: item?.itemGroupId ?? "",
    shade: item?.shade ?? "",
    packSize: decimalText(item?.packSize),
    packUnitId: item?.packUnitId ?? "",
    baseUnitId: item?.baseUnitId ?? "",
    hsnCode: item?.hsnCode ?? "",
    gstRate: item ? decimalText(item.gstRate) : DEFAULT_GST_RATE,
    mrp: decimalText(item?.mrp),
    trackStock: item?.trackStock ?? true,
    description: item?.description ?? "",
  };
}

/** Active options plus the one already chosen. */
const choices = <T extends { id: string; isActive: boolean }>(
  rows: T[],
  chosen: string | null | undefined,
  label: (row: T) => string,
) => rows.filter((row) => row.isActive || row.id === chosen).map((row) => ({ value: row.id, label: label(row) }));

/** Create or edit an item (the Details tab). The name is suggested from brand, group, shade and pack size. */
export function ItemForm(props: ItemFormProps) {
  const { item, options, labels, itemsPath } = props;
  const router = useRouter();
  const { form, onSubmit, pending, formError } = useActionForm({
    schema: itemCreateSchema,
    action: (values: ItemCreateValues): Promise<ActionResult<unknown>> =>
      props.item
        ? props.onSubmit({ ...values, id: props.item.id, version: props.item.version })
        : props.onSubmit(values),
    defaultValues: defaultValues(item),
    successMessage: item ? "Item saved." : "Item created.",
    onSuccess: (data) => {
      if (!item) router.push(`${itemsPath}/${(data as { itemId: string }).itemId}`);
    },
  });
  const { errors } = form.formState;
  const [productName, setProductName] = useState("");
  // A new item's name follows the suggestion until the user types one; a new item's GST follows the category.
  const [followName, setFollowName] = useState(!item);
  const [followGst, setFollowGst] = useState(!item);
  const [brandId, itemGroupId, shade, packSize, packUnitId, name] = useWatch({
    control: form.control,
    name: ["brandId", "itemGroupId", "shade", "packSize", "packUnitId", "name"],
  });

  const group = options.groups.find((g) => g.id === itemGroupId);
  const suggestion =
    group || productName.trim()
      ? buildItemDisplayName({
          brand: options.brands.find((b) => b.id === brandId)?.name,
          group: group?.name,
          name: productName,
          shade,
          packSize,
          packUnit: options.units.find((u) => u.id === packUnitId)?.code,
        })
      : "";

  useEffect(() => {
    if (followName && suggestion) form.setValue("name", suggestion);
  }, [followName, suggestion, form]);

  const chooseCategory = (categoryId: string) => {
    form.setValue("categoryId", categoryId);
    if (!followGst) return;
    const rate = options.categories.find((c) => c.id === categoryId)?.defaultGstRate;
    form.setValue("gstRate", rate ? decimalText(rate) : DEFAULT_GST_RATE);
  };
  const chooseGroup = (groupId: string) => {
    form.setValue("itemGroupId", groupId);
    const chosen = options.groups.find((g) => g.id === groupId);
    // Only active ones: an inactive brand or category cannot be saved on an item.
    const brandId = options.brands.find((b) => b.id === chosen?.brandId && b.isActive)?.id;
    const categoryId = options.categories.find((c) => c.id === chosen?.categoryId && c.isActive)?.id;
    if (brandId && !form.getValues("brandId")) form.setValue("brandId", brandId);
    if (categoryId && !form.getValues("categoryId")) chooseCategory(categoryId);
  };

  const unitOptions = options.units.map((u) => ({ value: u.id, label: `${u.code} · ${u.name}` }));
  // A deactivated unit the item still uses is not in the list.
  const withCurrent = (id: string | null | undefined, code: string | null | undefined) =>
    id && !unitOptions.some((u) => u.value === id)
      ? [...unitOptions, { value: id, label: code ?? "Current unit" }]
      : unitOptions;

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="max-w-3xl">
      <FieldGroup className="gap-8">
        <FormError message={formError} />

        <FieldSet>
          <FieldLegend>Item</FieldLegend>
          <div className="grid gap-4 sm:grid-cols-2">
            <Controller
              control={form.control}
              name="brandId"
              render={({ field }) => (
                <FormField id="item-brand" label={labels.brand} error={errors.brandId}>
                  <OptionSelect
                    id="item-brand"
                    value={field.value ?? ""}
                    onChange={field.onChange}
                    options={choices(options.brands, item?.brandId, (b) => b.name)}
                    noneLabel="No brand"
                    invalid={Boolean(errors.brandId)}
                  />
                </FormField>
              )}
            />
            <Controller
              control={form.control}
              name="categoryId"
              render={({ field }) => (
                <FormField id="item-category" label="Category" error={errors.categoryId}>
                  <OptionSelect
                    id="item-category"
                    value={field.value ?? ""}
                    onChange={chooseCategory}
                    options={choices(options.categories, item?.categoryId, (c) => c.path)}
                    noneLabel="No category"
                    invalid={Boolean(errors.categoryId)}
                  />
                </FormField>
              )}
            />
            <Controller
              control={form.control}
              name="itemGroupId"
              render={({ field }) => (
                <FormField id="item-group" label="Item group" error={errors.itemGroupId}>
                  <OptionSelect
                    id="item-group"
                    value={field.value ?? ""}
                    onChange={chooseGroup}
                    options={choices(options.groups, item?.itemGroupId, (g) => g.name)}
                    noneLabel="No group"
                    invalid={Boolean(errors.itemGroupId)}
                  />
                </FormField>
              )}
            />
            {itemGroupId ? null : (
              <FormField
                id="item-product"
                label="Product name"
                description="Used to suggest the item name when there is no group."
              >
                <Input
                  id="item-product"
                  value={productName}
                  maxLength={120}
                  onChange={(event) => setProductName(event.target.value)}
                />
              </FormField>
            )}
            <TextField id="item-shade" label={labels.shade} error={errors.shade} {...form.register("shade")} />
            <FormField id="item-pack-size" label={labels.pack_size} error={errors.packSize}>
              <QtyInput id="item-pack-size" aria-invalid={Boolean(errors.packSize)} {...form.register("packSize")} />
            </FormField>
            <Controller
              control={form.control}
              name="packUnitId"
              render={({ field }) => (
                <FormField
                  id="item-pack-unit"
                  label="Pack unit"
                  description="What one pack contains, e.g. LTR."
                  error={errors.packUnitId}
                >
                  <OptionSelect
                    id="item-pack-unit"
                    value={field.value ?? ""}
                    onChange={field.onChange}
                    options={withCurrent(item?.packUnitId, item?.packUnitCode)}
                    noneLabel="No pack unit"
                    invalid={Boolean(errors.packUnitId)}
                  />
                </FormField>
              )}
            />
          </div>
          <TextField
            id="item-name"
            label="Name"
            required
            maxLength={200}
            error={errors.name}
            {...form.register("name", {
              onChange: (event) => setFollowName(!item && !event.target.value),
            })}
          />
          {suggestion && suggestion !== name ? (
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <span>Suggested: {suggestion}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setFollowName(!item);
                  form.setValue("name", suggestion, { shouldDirty: true });
                }}
              >
                Use this name
              </Button>
            </div>
          ) : null}
        </FieldSet>

        <FieldSet>
          <FieldLegend>Stock and tax</FieldLegend>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              id="item-sku"
              label={labels.sku}
              maxLength={40}
              spellCheck={false}
              description={item ? undefined : "Leave blank to number it automatically."}
              error={errors.sku}
              {...form.register("sku")}
            />
            <Controller
              control={form.control}
              name="baseUnitId"
              render={({ field }) => (
                <FormField
                  id="item-unit"
                  label={labels.unit}
                  description={
                    item?.baseUnitLocked
                      ? "Locked because stock has moved. Create a new item to use another unit."
                      : "How stock is counted."
                  }
                  error={errors.baseUnitId}
                >
                  <OptionSelect
                    id="item-unit"
                    value={field.value ?? ""}
                    onChange={field.onChange}
                    options={withCurrent(item?.baseUnitId, item?.baseUnitCode)}
                    placeholder="Choose a unit"
                    disabled={item?.baseUnitLocked}
                    invalid={Boolean(errors.baseUnitId)}
                  />
                </FormField>
              )}
            />
            <TextField
              id="item-hsn"
              label={labels.hsn}
              inputMode="numeric"
              maxLength={8}
              error={errors.hsnCode}
              {...form.register("hsnCode")}
            />
            <FormField id="item-gst" label="GST rate (%)" error={errors.gstRate}>
              <PercentInput
                id="item-gst"
                aria-invalid={Boolean(errors.gstRate)}
                {...form.register("gstRate", { onChange: () => setFollowGst(false) })}
              />
            </FormField>
            <FormField id="item-mrp" label={`${labels.mrp} (₹)`} error={errors.mrp}>
              <MoneyInput id="item-mrp" aria-invalid={Boolean(errors.mrp)} {...form.register("mrp")} />
            </FormField>
          </div>
          <CheckboxField id="item-track-stock" label="Track stock" control={form.control} name="trackStock" />
          <TextAreaField
            id="item-description"
            label="Description"
            error={errors.description}
            {...form.register("description")}
          />
        </FieldSet>

        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : item ? "Save item" : "Create item"}
          </Button>
          <Button variant="outline" asChild>
            <Link href={itemsPath}>Cancel</Link>
          </Button>
        </div>
      </FieldGroup>
    </form>
  );
}
