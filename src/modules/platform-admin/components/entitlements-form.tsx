"use client";

import { useWatch } from "react-hook-form";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import type { Entitlements } from "@/core/entitlements/registry";
import type { ActionResult } from "@/core/errors";
import { useActionForm } from "@/hooks/use-action-form";
import type { OrgUsage } from "@/modules/tenancy/types";
import { entitlementsUpdateSchema } from "@/modules/tenancy/validators";
import { EntitlementFields, entitlementItems } from "./entitlement-fields";
import { FormError } from "@/components/shared/form/form-fields";

type Values = z.input<typeof entitlementsUpdateSchema>;

/** Limits and features of one organization. The server action is passed in. */
export function EntitlementsForm({
  entitlements,
  usage,
  onSubmit,
}: {
  entitlements: Entitlements;
  usage: OrgUsage;
  onSubmit: (values: Values) => Promise<ActionResult<unknown>>;
}) {
  const {
    form,
    onSubmit: submit,
    pending,
    formError,
  } = useActionForm({
    schema: entitlementsUpdateSchema,
    action: onSubmit,
    defaultValues: { entitlements: entitlementItems(entitlements) },
    successMessage: "Entitlements saved.",
  });
  const items = useWatch({ control: form.control, name: "entitlements" });
  const { errors, isSubmitted } = form.formState;

  return (
    <form method="post" onSubmit={submit} noValidate className="max-w-3xl">
      <FieldGroup>
        <FormError message={formError} />
        <EntitlementFields
          items={items}
          onChange={(index, value) =>
            form.setValue(`entitlements.${index}.value`, value, { shouldValidate: isSubmitted })
          }
          errorOf={(index) => errors.entitlements?.[index]?.value}
          current={entitlements}
          usage={usage}
        />
        <Button type="submit" disabled={pending} className="self-start">
          {pending ? "Saving…" : "Save entitlements"}
        </Button>
      </FieldGroup>
    </form>
  );
}
