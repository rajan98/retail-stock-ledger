"use client";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { changePasswordAction } from "@/core/auth/actions";
import { MIN_PASSWORD_LENGTH } from "@/core/auth/password";
import { changePasswordSchema } from "@/core/auth/validators";
import { useActionForm } from "@/hooks/use-action-form";

const FIELDS = [
  { name: "currentPassword", label: "Current password", autoComplete: "current-password" },
  { name: "newPassword", label: "New password", autoComplete: "new-password" },
  { name: "confirmPassword", label: "Repeat new password", autoComplete: "new-password" },
] as const;

export function ChangePasswordForm() {
  const { form, onSubmit, pending, formError } = useActionForm({
    schema: changePasswordSchema,
    action: changePasswordAction,
    defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "" },
    successMessage: "Password changed. Your other sessions were signed out.",
    onSuccess: () => form.reset(),
  });
  const { errors } = form.formState;

  return (
    // method="post" keeps passwords out of the URL if the form is submitted before hydration.
    <form method="post" onSubmit={onSubmit} noValidate>
      <FieldGroup>
        {formError && (
          <Alert variant="destructive">
            <AlertDescription>{formError}</AlertDescription>
          </Alert>
        )}
        {FIELDS.map(({ name, label, autoComplete }) => (
          <Field key={name} data-invalid={Boolean(errors[name])}>
            <FieldLabel htmlFor={name}>{label}</FieldLabel>
            <Input
              id={name}
              type="password"
              autoComplete={autoComplete}
              aria-invalid={Boolean(errors[name])}
              {...form.register(name)}
            />
            {name === "newPassword" && <FieldDescription>At least {MIN_PASSWORD_LENGTH} characters.</FieldDescription>}
            <FieldError errors={[errors[name]]} />
          </Field>
        ))}
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Change password"}
        </Button>
      </FieldGroup>
    </form>
  );
}
