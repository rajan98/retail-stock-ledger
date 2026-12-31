"use client";

import { useState } from "react";
import { Controller } from "react-hook-form";
import type { z } from "zod";
import { ActionConfirmDialog } from "@/components/shared/action-confirm-dialog";
import { RateInput } from "@/components/shared/form/decimal-inputs";
import { FormError, FormField } from "@/components/shared/form/form-fields";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ActionResult } from "@/core/errors";
import { useActionForm } from "@/hooks/use-action-form";
import type { ItemDetail } from "../../queries/items";
import type { UnitOption } from "../../types";
import { unitConversionSchema } from "../../validators";
import { CheckboxField } from "@/components/shared/form/checkbox-field";
import { conversionText, decimalText } from "./format";
import { OptionSelect } from "@/components/shared/form/option-select";

export type UnitConversionValues = z.input<typeof unitConversionSchema>;

export type UnitConversionsProps = {
  item: Pick<ItemDetail, "id" | "baseUnitId" | "baseUnitCode" | "conversions">;
  units: UnitOption[];
  /** Present when the user may write the catalog. */
  actions?: {
    save: (values: UnitConversionValues) => Promise<ActionResult<unknown>>;
    remove: (values: { itemId: string; id: string }) => Promise<ActionResult<unknown>>;
  };
};

type Conversion = ItemDetail["conversions"][number];

const EMPTY = { unitId: "", factorToBase: "", isPurchaseDefault: false, isSaleDefault: false };

function ConversionForm({
  item,
  units,
  editing,
  onSave,
  onDone,
}: Pick<UnitConversionsProps, "item" | "units"> & {
  editing: Conversion | null;
  onSave: (values: UnitConversionValues) => Promise<ActionResult<unknown>>;
  onDone: () => void;
}) {
  const { form, onSubmit, pending, formError } = useActionForm({
    schema: unitConversionSchema,
    action: onSave,
    defaultValues: editing
      ? {
          itemId: item.id,
          unitId: editing.unitId,
          factorToBase: decimalText(editing.factorToBase),
          isPurchaseDefault: editing.isPurchaseDefault,
          isSaleDefault: editing.isSaleDefault,
        }
      : { itemId: item.id, ...EMPTY },
    successMessage: "Unit saved.",
    onSuccess: () => {
      form.reset({ itemId: item.id, ...EMPTY });
      onDone();
    },
  });
  const { errors } = form.formState;

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="flex max-w-xl flex-col gap-3">
      <h3 className="font-medium">{editing ? `Edit ${editing.unitCode}` : "Add a unit"}</h3>
      <FormError message={formError} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Controller
          control={form.control}
          name="unitId"
          render={({ field }) => (
            <FormField id="conversion-unit" label="Unit" error={errors.unitId}>
              <OptionSelect
                id="conversion-unit"
                value={field.value}
                onChange={field.onChange}
                options={units
                  .filter((u) => u.id !== item.baseUnitId)
                  .map((u) => ({ value: u.id, label: `${u.code} · ${u.name}` }))}
                placeholder="Choose a unit"
                disabled={Boolean(editing)}
                invalid={Boolean(errors.unitId)}
              />
            </FormField>
          )}
        />
        <FormField id="conversion-factor" label={`${item.baseUnitCode} in one unit`} error={errors.factorToBase}>
          <RateInput
            id="conversion-factor"
            aria-invalid={Boolean(errors.factorToBase)}
            {...form.register("factorToBase")}
          />
        </FormField>
      </div>
      <CheckboxField
        id="conversion-purchase"
        label="Default for purchases"
        control={form.control}
        name="isPurchaseDefault"
      />
      <CheckboxField id="conversion-sale" label="Default for sales" control={form.control} name="isSaleDefault" />
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save unit"}
        </Button>
        {editing ? (
          <Button type="button" variant="outline" onClick={onDone}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}

/** Extra purchase and sale units of an item (the Units tab). */
export function UnitConversions({ item, units, actions }: UnitConversionsProps) {
  const [editing, setEditing] = useState<Conversion | null>(null);
  const [removing, setRemoving] = useState<Conversion | null>(null);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">Stock is counted in {item.baseUnitCode}.</p>
      {item.conversions.length === 0 ? (
        <p className="text-sm">No other units.</p>
      ) : (
        <div className="max-w-xl rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Unit</TableHead>
                <TableHead>Default for</TableHead>
                {actions ? (
                  <TableHead className="text-right">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                ) : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {item.conversions.map((conversion) => (
                <TableRow key={conversion.id}>
                  <TableCell>{conversionText(conversion, item.baseUnitCode)}</TableCell>
                  <TableCell>
                    {[conversion.isPurchaseDefault && "Purchases", conversion.isSaleDefault && "Sales"]
                      .filter(Boolean)
                      .join(", ") || "—"}
                  </TableCell>
                  {actions ? (
                    <TableCell className="text-right">
                      <Button variant="ghost" size="sm" onClick={() => setEditing(conversion)}>
                        Edit
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setRemoving(conversion)}>
                        Remove
                      </Button>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {actions ? (
        <ConversionForm
          key={editing?.id ?? "new"}
          item={item}
          units={units}
          editing={editing}
          onSave={actions.save}
          onDone={() => setEditing(null)}
        />
      ) : null}
      {actions && removing ? (
        <ActionConfirmDialog
          title={`Remove ${removing.unitCode}?`}
          description="Past documents keep the factor they were saved with."
          confirmLabel="Remove"
          destructive
          action={() => actions.remove({ itemId: item.id, id: removing.id })}
          successMessage="Unit removed."
          onClose={() => {
            if (editing?.id === removing.id) setEditing(null);
            setRemoving(null);
          }}
        />
      ) : null}
    </div>
  );
}
