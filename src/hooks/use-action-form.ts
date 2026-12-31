"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState, useTransition } from "react";
import { useForm, type DefaultValues, type FieldValues, type Path, type Resolver } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import type { ActionResult } from "@/core/errors";

type Options<I extends FieldValues, R> = {
  /** The same Zod schema the server action validates with. */
  schema: z.ZodType<unknown, I>;
  /** A server action; for tenant actions pass `(v) => action({ orgSlug, storeCode }, v)`. */
  action: (values: I) => Promise<ActionResult<R>>;
  defaultValues: DefaultValues<I>;
  successMessage?: string;
  onSuccess?: (data: R) => void;
};

/** React Hook Form + server action: client validation, server field errors and toasts. */
export function useActionForm<I extends FieldValues, R>({
  schema,
  action,
  defaultValues,
  successMessage,
  onSuccess,
}: Options<I, R>) {
  const [pending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  // `raw: true`: the server receives what the user typed and applies the same transforms itself.
  const resolver = zodResolver(schema as never, undefined, { raw: true }) as unknown as Resolver<I>;
  const form = useForm<I>({ resolver, defaultValues });

  const onSubmit = form.handleSubmit((values) => {
    setFormError(null);
    startTransition(async () => {
      const result = await action(values);
      if (result.ok) {
        if (successMessage) toast.success(successMessage);
        onSuccess?.(result.data);
        return;
      }
      for (const [field, messages] of Object.entries(result.error.fieldErrors ?? {})) {
        form.setError(field as Path<I>, { message: messages[0] });
      }
      setFormError(result.error.message);
      toast.error(result.error.message);
    });
  });

  return { form, onSubmit, pending, formError };
}
