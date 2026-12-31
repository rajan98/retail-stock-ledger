"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { signInAction } from "@/core/auth/actions";
import { signInSchema } from "@/core/auth/validators";
import { useActionForm } from "@/hooks/use-action-form";

export function LoginForm() {
  const router = useRouter();
  const [signedIn, setSignedIn] = useState(false);
  const { form, onSubmit, pending, formError } = useActionForm({
    schema: signInSchema,
    action: signInAction,
    defaultValues: { email: "", password: "" },
    onSuccess: () => {
      setSignedIn(true);
      router.replace("/app");
    },
  });
  const { errors } = form.formState;
  const busy = pending || signedIn;

  return (
    // method="post" keeps the password out of the URL if the form is submitted before hydration.
    <form method="post" onSubmit={onSubmit} noValidate>
      <FieldGroup>
        {formError && (
          <Alert variant="destructive">
            <AlertDescription>{formError}</AlertDescription>
          </Alert>
        )}
        <Field data-invalid={Boolean(errors.email)}>
          <FieldLabel htmlFor="email">Email</FieldLabel>
          <Input
            id="email"
            type="email"
            autoComplete="username"
            autoFocus
            aria-invalid={Boolean(errors.email)}
            {...form.register("email")}
          />
          <FieldError errors={[errors.email]} />
        </Field>
        <Field data-invalid={Boolean(errors.password)}>
          <FieldLabel htmlFor="password">Password</FieldLabel>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            aria-invalid={Boolean(errors.password)}
            {...form.register("password")}
          />
          <FieldError errors={[errors.password]} />
        </Field>
        <Button type="submit" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </Button>
      </FieldGroup>
    </form>
  );
}
