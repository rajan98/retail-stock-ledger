"use client";

import type { FormEventHandler, ReactNode } from "react";
import { Controller, type Control, type FieldPath, type FieldValues } from "react-hook-form";
import type { z } from "zod";
import { FormError, FormField } from "@/components/shared/form/form-fields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FieldGroup } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** One schema type for a create/edit form: the edit values are a superset of the create values. */
export function formSchema<T>(
  editing: boolean,
  create: z.ZodType,
  update: z.ZodType<unknown, T>,
): z.ZodType<unknown, T> {
  return editing ? update : (create as z.ZodType<unknown, T>);
}

/** A small form dialog. Mount only while open, so every opening starts with a fresh form. */
export function MasterDialog({
  title,
  submitLabel,
  pending,
  formError,
  onSubmit,
  onClose,
  children,
}: {
  title: string;
  submitLabel: string;
  pending: boolean;
  formError: string | null;
  onSubmit: FormEventHandler<HTMLFormElement>;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <form method="post" onSubmit={onSubmit} noValidate>
          <FieldGroup>
            <FormError message={formError} />
            {children}
            <DialogFooter>
              <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "Saving…" : submitLabel}
              </Button>
            </DialogFooter>
          </FieldGroup>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// Radix items cannot have an empty value.
const NONE = "__none";

/** An optional choice stored as an id string; "" means none. */
export function OptionalSelectField<T extends FieldValues>({
  id,
  label,
  name,
  control,
  options,
  noneLabel = "None",
}: {
  id: string;
  label: string;
  name: FieldPath<T>;
  control: Control<T>;
  options: { value: string; label: string }[];
  noneLabel?: string;
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <FormField id={id} label={label} error={fieldState.error}>
          <Select value={field.value || NONE} onValueChange={(value) => field.onChange(value === NONE ? "" : value)}>
            <SelectTrigger id={id} aria-invalid={Boolean(fieldState.error)} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>{noneLabel}</SelectItem>
              {options.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
      )}
    />
  );
}
