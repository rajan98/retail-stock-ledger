// Labelled form fields and the form-level error, shared by every form.
import type { ComponentProps, ReactNode } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

type CommonProps = {
  id: string;
  label: string;
  error?: { message?: string };
  description?: ReactNode;
};

/** Label, description and error around any input that carries the same `id`. */
export function FormField({ id, label, error, description, children }: CommonProps & { children: ReactNode }) {
  return (
    <Field data-invalid={Boolean(error)}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {children}
      {description ? <FieldDescription>{description}</FieldDescription> : null}
      <FieldError errors={[error]} />
    </Field>
  );
}

export function TextField({ id, label, error, description, ...props }: CommonProps & ComponentProps<typeof Input>) {
  return (
    <FormField id={id} label={label} error={error} description={description}>
      <Input id={id} aria-invalid={Boolean(error)} {...props} />
    </FormField>
  );
}

export function TextAreaField({
  id,
  label,
  error,
  description,
  ...props
}: CommonProps & ComponentProps<typeof Textarea>) {
  return (
    <FormField id={id} label={label} error={error} description={description}>
      <Textarea id={id} aria-invalid={Boolean(error)} {...props} />
    </FormField>
  );
}

/** The error of the whole form, e.g. a reached limit or a conflict. */
export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <Alert variant="destructive">
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}
