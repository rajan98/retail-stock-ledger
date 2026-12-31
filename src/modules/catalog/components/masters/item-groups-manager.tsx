"use client";

import { useMemo } from "react";
import type { z } from "zod";
import { createDataTableColumnHelper } from "@/components/shared/data-table";
import { TextField } from "@/components/shared/form/form-fields";
import type { ActionResult } from "@/core/errors";
import { useActionForm } from "@/hooks/use-action-form";
import type { BrandOption, CategoryOption, ItemGroupOption } from "../../types";
import { itemGroupSchema, itemGroupUpdateSchema } from "../../validators";
import { formSchema, MasterDialog, OptionalSelectField } from "./master-dialog";
import { MasterList } from "./master-list";

export type ItemGroupValues = z.input<typeof itemGroupSchema>;
export type ItemGroupUpdateValues = z.input<typeof itemGroupUpdateSchema>;

export type ItemGroupsManagerProps = {
  groups: ItemGroupOption[];
  /** Every brand and category, including inactive ones, to name the ones in use. */
  brands: BrandOption[];
  categories: CategoryOption[];
  canEdit: boolean;
  onCreate: (values: ItemGroupValues) => Promise<ActionResult<unknown>>;
  onUpdate: (values: ItemGroupUpdateValues) => Promise<ActionResult<unknown>>;
};

const column = createDataTableColumnHelper<ItemGroupOption>();

function ItemGroupDialog({
  group,
  brands,
  categories,
  onCreate,
  onUpdate,
  onClose,
}: Omit<ItemGroupsManagerProps, "groups" | "canEdit"> & { group: ItemGroupOption | null; onClose: () => void }) {
  const values = { name: group?.name ?? "", brandId: group?.brandId ?? "", categoryId: group?.categoryId ?? "" };
  const { form, onSubmit, pending, formError } = useActionForm<ItemGroupUpdateValues, unknown>({
    schema: formSchema<ItemGroupUpdateValues>(group !== null, itemGroupSchema, itemGroupUpdateSchema),
    action: group ? onUpdate : onCreate,
    defaultValues: group ? { ...values, id: group.id, isActive: group.isActive } : values,
    successMessage: group ? "Item group saved." : "Item group added.",
    onSuccess: onClose,
  });

  return (
    <MasterDialog
      title={group ? "Edit item group" : "Add item group"}
      submitLabel={group ? "Save" : "Add item group"}
      pending={pending}
      formError={formError}
      onSubmit={onSubmit}
      onClose={onClose}
    >
      <TextField
        id="group-name"
        label="Name"
        autoComplete="off"
        description="The product family shared by its shades and pack sizes."
        error={form.formState.errors.name}
        {...form.register("name")}
      />
      <OptionalSelectField
        id="group-brand"
        label="Brand"
        name="brandId"
        control={form.control}
        options={brands
          .filter((brand) => brand.isActive || brand.id === group?.brandId)
          .map((brand) => ({ value: brand.id, label: brand.name }))}
      />
      <OptionalSelectField
        id="group-category"
        label="Category"
        name="categoryId"
        control={form.control}
        options={categories
          .filter((category) => category.isActive || category.id === group?.categoryId)
          .map((category) => ({ value: category.id, label: category.path }))}
      />
    </MasterDialog>
  );
}

/** Item group list with brand and category, add, edit and activate or deactivate. */
export function ItemGroupsManager({ groups, brands, categories, canEdit, onCreate, onUpdate }: ItemGroupsManagerProps) {
  const columns = useMemo(() => {
    const brandNames = new Map(brands.map((brand) => [brand.id, brand.name]));
    const categoryPaths = new Map(categories.map((category) => [category.id, category.path]));
    return column.columns([
      column.accessor("name", { header: "Name", meta: { mobile: "title" } }),
      column.accessor((row) => brandNames.get(row.brandId ?? "") ?? "—", { id: "brand", header: "Brand" }),
      column.accessor((row) => categoryPaths.get(row.categoryId ?? "") ?? "—", {
        id: "category",
        header: "Category",
      }),
    ]);
  }, [brands, categories]);

  return (
    <MasterList
      rows={groups}
      columns={columns}
      noun="item group"
      plural="item groups"
      canEdit={canEdit}
      renderDialog={(group, close) => (
        <ItemGroupDialog
          group={group}
          brands={brands}
          categories={categories}
          onCreate={onCreate}
          onUpdate={onUpdate}
          onClose={close}
        />
      )}
      setActive={(group, isActive) =>
        onUpdate({
          id: group.id,
          name: group.name,
          brandId: group.brandId,
          categoryId: group.categoryId,
          isActive,
        })
      }
    />
  );
}
