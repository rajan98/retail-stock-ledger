"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Field, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type SettingsScopeSelectProps = {
  /** The preferences page; `?store=<id>` selects a store. */
  basePath: string;
  storeId: string | null;
  stores: { id: string; name: string; isActive: boolean }[];
};

const ORG = "__org";

/** Chooses between organization-wide preferences and those of one store. */
export function SettingsScopeSelect({ basePath, storeId, stores }: SettingsScopeSelectProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <Field className="mb-4 max-w-sm" data-disabled={pending}>
      <FieldLabel htmlFor="settings-scope">Preferences for</FieldLabel>
      <Select
        value={storeId ?? ORG}
        disabled={pending}
        onValueChange={(value) =>
          startTransition(() => router.push(value === ORG ? basePath : `${basePath}?store=${value}`))
        }
      >
        <SelectTrigger id="settings-scope" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ORG}>Organization (all stores)</SelectItem>
          {stores.map((store) => (
            <SelectItem key={store.id} value={store.id}>
              {store.name}
              {store.isActive ? "" : " (inactive)"}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}
