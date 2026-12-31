"use client";

import { Controller } from "react-hook-form";
import type { z } from "zod";
import { createDataTableColumnHelper } from "@/components/shared/data-table";
import { TextField } from "@/components/shared/form/form-fields";
import { StatusBadge } from "@/components/shared/status-badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import type { ActionResult } from "@/core/errors";
import { useActionForm } from "@/hooks/use-action-form";
import type { UnitOption } from "../../types";
import { unitSchema, unitUpdateSchema } from "../../validators";
import { formSchema, MasterDialog } from "./master-dialog";
import { MasterList } from "./master-list";

export type UnitValues = z.input<typeof unitSchema>;
export type UnitUpdateValues = z.input<typeof unitUpdateSchema>;
export type UnitRow = UnitOption & { isActive: boolean };

export type UnitsManagerProps = {
  /** Standard units and the organization's own. */
  units: UnitRow[];
  canEdit: boolean;
  onCreate: (values: UnitValues) => Promise<ActionResult<unknown>>;
  onUpdate: (values: UnitUpdateValues) => Promise<ActionResult<unknown>>;
};

const column = createDataTableColumnHelper<UnitRow>();

const columns = column.columns([
  column.accessor("code", { header: "Code", meta: { mobile: "title" } }),
  column.accessor("name", { header: "Name" }),
  column.accessor((row) => (row.allowsDecimal ? "Yes" : "No"), { id: "allowsDecimal", header: "Decimal quantities" }),
  column.accessor("isSystem", {
    header: "Type",
    cell: ({ row }) =>
      row.original.isSystem ? <StatusBadge status="standard" /> : <StatusBadge status="custom" label="Your unit" />,
  }),
]);

function UnitDialog({
  unit,
  onCreate,
  onUpdate,
  onClose,
}: Pick<UnitsManagerProps, "onCreate" | "onUpdate"> & { unit: UnitRow | null; onClose: () => void }) {
  const values = { code: unit?.code ?? "", name: unit?.name ?? "", allowsDecimal: unit?.allowsDecimal ?? false };
  const { form, onSubmit, pending, formError } = useActionForm<UnitUpdateValues, unknown>({
    schema: formSchema<UnitUpdateValues>(unit !== null, unitSchema, unitUpdateSchema),
    action: unit ? onUpdate : onCreate,
    defaultValues: unit ? { ...values, id: unit.id, isActive: unit.isActive } : values,
    successMessage: unit ? "Unit saved." : "Unit added.",
    onSuccess: onClose,
  });
  const { errors } = form.formState;

  return (
    <MasterDialog
      title={unit ? "Edit unit" : "Add unit"}
      submitLabel={unit ? "Save" : "Add unit"}
      pending={pending}
      formError={formError}
      onSubmit={onSubmit}
      onClose={onClose}
    >
      <TextField
        id="unit-code"
        label="Code"
        autoComplete="off"
        maxLength={8}
        className="uppercase"
        description="Up to 8 letters or numbers, e.g. DRUM."
        error={errors.code}
        {...form.register("code")}
      />
      <TextField id="unit-name" label="Name" autoComplete="off" error={errors.name} {...form.register("name")} />
      <Controller
        control={form.control}
        name="allowsDecimal"
        render={({ field }) => (
          <Field orientation="horizontal">
            <Checkbox
              id="unit-decimal"
              checked={field.value}
              onCheckedChange={(checked) => field.onChange(checked === true)}
            />
            <FieldLabel htmlFor="unit-decimal">Allows decimal quantities (e.g. 1.5 KG)</FieldLabel>
          </Field>
        )}
      />
    </MasterDialog>
  );
}

/** Units list; standard units are read-only, the organization's own can be added and edited. */
export function UnitsManager({ units, canEdit, onCreate, onUpdate }: UnitsManagerProps) {
  return (
    <MasterList
      rows={units}
      columns={columns}
      noun="unit"
      plural="units"
      canEdit={canEdit}
      isLocked={(unit) => unit.isSystem}
      renderDialog={(unit, close) => <UnitDialog unit={unit} onCreate={onCreate} onUpdate={onUpdate} onClose={close} />}
      setActive={(unit, isActive) =>
        onUpdate({ id: unit.id, code: unit.code, name: unit.name, allowsDecimal: unit.allowsDecimal, isActive })
      }
    />
  );
}
