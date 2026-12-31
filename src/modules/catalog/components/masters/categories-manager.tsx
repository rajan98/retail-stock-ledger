"use client";

import type { z } from "zod";
import { createDataTableColumnHelper } from "@/components/shared/data-table";
import { PercentInput } from "@/components/shared/form/decimal-inputs";
import { FormField, TextField } from "@/components/shared/form/form-fields";
import type { ActionResult } from "@/core/errors";
import { formatPct } from "@/core/money";
import { useActionForm } from "@/hooks/use-action-form";
import { parentProblem } from "../../category-tree";
import type { CategoryOption } from "../../types";
import { categorySchema, categoryUpdateSchema } from "../../validators";
import { formSchema, MasterDialog, OptionalSelectField } from "./master-dialog";
import { MasterList } from "./master-list";

export type CategoryValues = z.input<typeof categorySchema>;
export type CategoryUpdateValues = z.input<typeof categoryUpdateSchema>;
export type CategoryRow = CategoryOption & { sortOrder: number };

export type CategoriesManagerProps = {
  /** Every category of the organization, in display order. */
  categories: CategoryRow[];
  canEdit: boolean;
  onCreate: (values: CategoryValues) => Promise<ActionResult<unknown>>;
  onUpdate: (values: CategoryUpdateValues) => Promise<ActionResult<unknown>>;
};

const column = createDataTableColumnHelper<CategoryRow>();

const columns = column.columns([
  column.accessor("path", { header: "Category", meta: { mobile: "title" } }),
  column.accessor((row) => (row.defaultGstRate === null ? "—" : formatPct(row.defaultGstRate)), {
    id: "defaultGstRate",
    header: "Default GST",
    meta: { align: "right" },
  }),
  column.accessor("sortOrder", { header: "Sort order", meta: { align: "right" } }),
]);

function CategoryDialog({
  category,
  categories,
  onCreate,
  onUpdate,
  onClose,
}: Pick<CategoriesManagerProps, "categories" | "onCreate" | "onUpdate"> & {
  category: CategoryRow | null;
  onClose: () => void;
}) {
  const values = {
    name: category?.name ?? "",
    parentId: category?.parentId ?? "",
    sortOrder: String(category?.sortOrder ?? 0),
    defaultGstRate: category?.defaultGstRate ?? "",
  };
  const { form, onSubmit, pending, formError } = useActionForm<CategoryUpdateValues, unknown>({
    schema: formSchema<CategoryUpdateValues>(category !== null, categorySchema, categoryUpdateSchema),
    action: category ? onUpdate : onCreate,
    defaultValues: category ? { ...values, id: category.id, isActive: category.isActive } : values,
    successMessage: category ? "Category saved." : "Category added.",
    onSuccess: onClose,
  });
  const { errors } = form.formState;

  // Active categories that keep the tree valid, plus the current parent.
  const parents = categories
    .filter(
      (parent) =>
        parent.id === category?.parentId ||
        (parent.isActive && !parentProblem(categories, category?.id ?? null, parent.id)),
    )
    .map((parent) => ({ value: parent.id, label: parent.path }));

  return (
    <MasterDialog
      title={category ? "Edit category" : "Add category"}
      submitLabel={category ? "Save" : "Add category"}
      pending={pending}
      formError={formError}
      onSubmit={onSubmit}
      onClose={onClose}
    >
      <TextField id="category-name" label="Name" autoComplete="off" error={errors.name} {...form.register("name")} />
      <OptionalSelectField
        id="category-parent"
        label="Parent category"
        name="parentId"
        control={form.control}
        options={parents}
        noneLabel="None (top level)"
      />
      <FormField
        id="category-gst"
        label="Default GST rate (%)"
        description="Suggested for new items in this category."
        error={errors.defaultGstRate}
      >
        <PercentInput
          id="category-gst"
          aria-invalid={Boolean(errors.defaultGstRate)}
          {...form.register("defaultGstRate")}
        />
      </FormField>
      <TextField
        id="category-sort"
        label="Sort order"
        inputMode="numeric"
        autoComplete="off"
        error={errors.sortOrder}
        {...form.register("sortOrder")}
      />
    </MasterDialog>
  );
}

/** Category tree as a list of "Parent › Child" paths, with add, edit and activate or deactivate. */
export function CategoriesManager({ categories, canEdit, onCreate, onUpdate }: CategoriesManagerProps) {
  return (
    <MasterList
      rows={categories}
      columns={columns}
      noun="category"
      plural="categories"
      canEdit={canEdit}
      renderDialog={(category, close) => (
        <CategoryDialog
          category={category}
          categories={categories}
          onCreate={onCreate}
          onUpdate={onUpdate}
          onClose={close}
        />
      )}
      setActive={(category, isActive) =>
        onUpdate({
          id: category.id,
          name: category.name,
          parentId: category.parentId,
          sortOrder: category.sortOrder,
          defaultGstRate: category.defaultGstRate,
          isActive,
        })
      }
    />
  );
}
