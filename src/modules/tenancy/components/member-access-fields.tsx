"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ORG_ROLES, type OrgRole } from "@/core/tenancy/types";

export type MemberStoreOption = { id: string; name: string; code: string; isActive: boolean };

export const ROLE_LABELS: Record<OrgRole, string> = {
  owner: "Owner",
  admin: "Admin",
  manager: "Manager",
  cashier: "Cashier",
  viewer: "Viewer",
};

const ROLE_HINTS: Record<OrgRole, string> = {
  owner: "Full control, including other owners.",
  admin: "Manages stores, users and settings, but not owners.",
  manager: "Runs purchases, stock, sales and reports.",
  cashier: "Sales and day-to-day entry in assigned stores only.",
  viewer: "Read-only access.",
};

/** Only an owner (or the super admin, `actorRole` null) may give the owner role. */
export function assignableRoles(actorRole: OrgRole | null): OrgRole[] {
  return ORG_ROLES.filter((role) => role !== "owner" || actorRole === null || actorRole === "owner");
}

export type AccessValue = { role: OrgRole; allStores: boolean; storeIds: string[] };

type Props = {
  idPrefix: string;
  value: AccessValue;
  onChange: (value: AccessValue) => void;
  actorRole: OrgRole | null;
  /** Active stores, plus inactive ones the member already has. */
  stores: MemberStoreOption[];
  errors: { role?: string; storeIds?: string };
};

/** Role and store access of a member. Cashiers can only be given specific stores. */
export function MemberAccessFields({ idPrefix, value, onChange, actorRole, stores, errors }: Props) {
  const toggleStore = (id: string, checked: boolean) =>
    onChange({
      ...value,
      storeIds: checked ? [...value.storeIds, id] : value.storeIds.filter((storeId) => storeId !== id),
    });

  return (
    <>
      <Field data-invalid={Boolean(errors.role)}>
        <FieldLabel htmlFor={`${idPrefix}-role`}>Role</FieldLabel>
        <Select
          value={value.role}
          onValueChange={(next) => {
            const role = next as OrgRole;
            onChange({ ...value, role, allStores: role === "cashier" ? false : value.allStores });
          }}
        >
          <SelectTrigger id={`${idPrefix}-role`} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {assignableRoles(actorRole).map((role) => (
              <SelectItem key={role} value={role}>
                {ROLE_LABELS[role]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <FieldDescription>{ROLE_HINTS[value.role]}</FieldDescription>
        <FieldError>{errors.role}</FieldError>
      </Field>

      <FieldSet data-invalid={Boolean(errors.storeIds)} className="gap-2">
        <FieldLegend variant="label">Store access</FieldLegend>
        {value.role !== "cashier" ? (
          <RadioGroup
            aria-label="Store access"
            value={value.allStores ? "all" : "some"}
            onValueChange={(next) => onChange({ ...value, allStores: next === "all" })}
          >
            <Field orientation="horizontal">
              <RadioGroupItem id={`${idPrefix}-all`} value="all" />
              <FieldLabel htmlFor={`${idPrefix}-all`}>All stores, including new ones</FieldLabel>
            </Field>
            <Field orientation="horizontal">
              <RadioGroupItem id={`${idPrefix}-some`} value="some" />
              <FieldLabel htmlFor={`${idPrefix}-some`}>Specific stores</FieldLabel>
            </Field>
          </RadioGroup>
        ) : null}
        {!value.allStores || value.role === "cashier" ? (
          stores.length === 0 ? (
            <p className="text-sm text-muted-foreground">Add a store first.</p>
          ) : (
            <ul className="flex max-h-48 flex-col gap-2 overflow-y-auto rounded-lg border p-3">
              {stores.map((store) => (
                <li key={store.id}>
                  <Field orientation="horizontal">
                    <Checkbox
                      id={`${idPrefix}-store-${store.id}`}
                      checked={value.storeIds.includes(store.id)}
                      onCheckedChange={(checked) => toggleStore(store.id, checked === true)}
                    />
                    <FieldLabel htmlFor={`${idPrefix}-store-${store.id}`}>
                      {store.name}
                      {store.isActive ? "" : " (inactive)"}
                    </FieldLabel>
                  </Field>
                </li>
              ))}
            </ul>
          )
        ) : null}
        <FieldError>{errors.storeIds}</FieldError>
      </FieldSet>
    </>
  );
}
