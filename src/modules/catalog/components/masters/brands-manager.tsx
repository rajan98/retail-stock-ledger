"use client";

import type { z } from "zod";
import { createDataTableColumnHelper } from "@/components/shared/data-table";
import { TextField } from "@/components/shared/form/form-fields";
import type { ActionResult } from "@/core/errors";
import { useActionForm } from "@/hooks/use-action-form";
import type { BrandOption } from "../../types";
import { brandSchema, brandUpdateSchema } from "../../validators";
import { formSchema, MasterDialog } from "./master-dialog";
import { MasterList } from "./master-list";

export type BrandValues = z.input<typeof brandSchema>;
export type BrandUpdateValues = z.input<typeof brandUpdateSchema>;

export type BrandsManagerProps = {
  brands: BrandOption[];
  canEdit: boolean;
  onCreate: (values: BrandValues) => Promise<ActionResult<unknown>>;
  onUpdate: (values: BrandUpdateValues) => Promise<ActionResult<unknown>>;
};

const column = createDataTableColumnHelper<BrandOption>();

const columns = column.columns([column.accessor("name", { header: "Name", meta: { mobile: "title" } })]);

function BrandDialog({
  brand,
  onCreate,
  onUpdate,
  onClose,
}: Pick<BrandsManagerProps, "onCreate" | "onUpdate"> & { brand: BrandOption | null; onClose: () => void }) {
  const { form, onSubmit, pending, formError } = useActionForm<BrandUpdateValues, unknown>({
    schema: formSchema<BrandUpdateValues>(brand !== null, brandSchema, brandUpdateSchema),
    action: brand ? onUpdate : onCreate,
    defaultValues: brand ? { id: brand.id, name: brand.name, isActive: brand.isActive } : { name: "" },
    successMessage: brand ? "Brand saved." : "Brand added.",
    onSuccess: onClose,
  });

  return (
    <MasterDialog
      title={brand ? "Edit brand" : "Add brand"}
      submitLabel={brand ? "Save" : "Add brand"}
      pending={pending}
      formError={formError}
      onSubmit={onSubmit}
      onClose={onClose}
    >
      <TextField
        id="brand-name"
        label="Name"
        autoComplete="off"
        error={form.formState.errors.name}
        {...form.register("name")}
      />
    </MasterDialog>
  );
}

/** Brand list with add, edit and activate or deactivate. Server actions are passed in. */
export function BrandsManager({ brands, canEdit, onCreate, onUpdate }: BrandsManagerProps) {
  return (
    <MasterList
      rows={brands}
      columns={columns}
      noun="brand"
      plural="brands"
      canEdit={canEdit}
      renderDialog={(brand, close) => (
        <BrandDialog brand={brand} onCreate={onCreate} onUpdate={onUpdate} onClose={close} />
      )}
      setActive={(brand, isActive) => onUpdate({ id: brand.id, name: brand.name, isActive })}
    />
  );
}
