"use client";

import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { ENTITLEMENT_KEYS, ENTITLEMENTS, type EntitlementKey, type Entitlements } from "@/core/entitlements/registry";
import type { OrgUsage } from "@/modules/tenancy/types";

export type EntitlementItem = { key: EntitlementKey; value: boolean | number | string };

/** The form value: every entitlement, in registry order. */
export const entitlementItems = (values: Entitlements): EntitlementItem[] =>
  ENTITLEMENT_KEYS.map((key) => ({ key, value: values[key] }));

const USAGE_OF: Partial<Record<EntitlementKey, { field: keyof OrgUsage; noun: string }>> = {
  "stores.max": { field: "activeStores", noun: "stores" },
  "users.max": { field: "activeUsers", noun: "users" },
};

function note(key: EntitlementKey, value: EntitlementItem["value"], current?: Entitlements, usage?: OrgUsage) {
  const limit = USAGE_OF[key];
  if (limit && usage && value !== "" && Number(value) < usage[limit.field]) {
    return {
      warning: true,
      text: `Below current usage (${usage[limit.field]} active ${limit.noun}). Existing ones keep working; no new ones can be added.`,
    };
  }
  if (key !== "ledger.internal") return null;
  if (current?.[key] && value === false) {
    return {
      warning: true,
      text: "Turning this off stops new internal entries and restricted views at once. History is kept: owners can still export complete records and reconcile days with their PIN.",
    };
  }
  return {
    warning: false,
    text: "Only organization owners can use it, after setting a personal PIN. Turning it off later keeps all history.",
  };
}

/** Inputs for every entitlement; used when creating an organization and when editing one. */
export function EntitlementFields({
  items,
  onChange,
  errorOf,
  current,
  usage,
}: {
  items: EntitlementItem[];
  onChange: (index: number, value: boolean | string) => void;
  errorOf: (index: number) => { message?: string } | undefined;
  /** Saved values and usage, for warnings; omitted for a new organization. */
  current?: Entitlements;
  usage?: OrgUsage;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {items.map(({ key, value }, index) => {
        const definition = ENTITLEMENTS[key];
        const id = `entitlement-${key.replace(".", "-")}`;
        const error = errorOf(index);
        const hint = note(key, value, current, usage);
        const description = hint ? (
          <FieldDescription className={hint.warning ? "text-amber-700 dark:text-amber-400" : undefined}>
            {hint.text}
          </FieldDescription>
        ) : null;

        return definition.type === "bool" ? (
          <Field key={key} data-invalid={Boolean(error)}>
            <div className="flex items-center justify-between gap-3">
              <FieldLabel htmlFor={id}>{definition.label}</FieldLabel>
              <Switch id={id} checked={value === true} onCheckedChange={(checked) => onChange(index, checked)} />
            </div>
            {description}
            <FieldError errors={[error]} />
          </Field>
        ) : (
          <Field key={key} data-invalid={Boolean(error)}>
            <FieldLabel htmlFor={id}>{definition.label}</FieldLabel>
            <Input
              id={id}
              type="number"
              inputMode="numeric"
              min={key === "users.max" ? 1 : 0}
              step={1}
              aria-invalid={Boolean(error)}
              value={String(value)}
              onChange={(event) => onChange(index, event.target.value)}
            />
            {description}
            <FieldError errors={[error]} />
          </Field>
        );
      })}
    </div>
  );
}
