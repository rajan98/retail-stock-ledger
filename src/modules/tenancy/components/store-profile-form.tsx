"use client";

// Store presentation profile (spec 11 §4): preset plus explicit overrides of one store. Never changes data,
// permissions or required fields. The server checks `org.settings.manage`; `canManage` only disables the form.
import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  CATALOG_COLUMN_LABELS,
  CATALOG_COLUMNS,
  DASHBOARD_CARD_LABELS,
  resolveStoreProfile,
  STORE_PROFILE_LABELS,
  STORE_PROFILES,
  type CatalogColumn,
  type StoreProfile,
  type StoreProfileOverrides,
} from "@/core/settings/store-profile";
import { updateSettingsAction } from "../actions";

export type StoreProfileFormProps = {
  orgSlug: string;
  storeId: string;
  /** Effective `store.profile` of the store. */
  profile: StoreProfile;
  /** Effective `store.profile_overrides` of the store. */
  overrides: StoreProfileOverrides;
  canManage: boolean;
};

export function StoreProfileForm(props: StoreProfileFormProps) {
  // Another store starts with fresh form state.
  return <ProfileFields key={props.storeId} {...props} />;
}

function ProfileFields({ orgSlug, storeId, canManage, ...saved }: StoreProfileFormProps) {
  const [profile, setProfile] = useState(saved.profile);
  const [overrides, setOverrides] = useState(saved.overrides);
  const [pending, startTransition] = useTransition();
  const resolved = resolveStoreProfile(profile, overrides);
  const disabled = !canManage || pending;

  const save = async (values: { key: "store.profile" | "store.profile_overrides"; value: unknown }[]) => {
    const result = await updateSettingsAction({ orgSlug }, { storeId, values });
    if (!result.ok) {
      toast.error(Object.values(result.error.fieldErrors ?? {})[0]?.[0] ?? result.error.message);
      return false;
    }
    toast.success("Store profile saved.");
    return true;
  };

  const setColumn = (column: CatalogColumn, visible: boolean) =>
    setOverrides((o) => ({ ...o, columns: { ...o.columns, [column]: visible } }));

  const setLabel = (column: CatalogColumn, label: string) =>
    setOverrides((o) => {
      const fieldLabels = { ...o.fieldLabels, [column]: label };
      if (!label) delete fieldLabels[column];
      return { ...o, fieldLabels };
    });

  const moveCard = (from: number, to: number) => {
    const cards = [...resolved.dashboardCards];
    cards.splice(to, 0, ...cards.splice(from, 1));
    setOverrides((o) => ({ ...o, dashboardCards: cards }));
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        startTransition(async () => {
          await save([
            { key: "store.profile", value: profile },
            { key: "store.profile_overrides", value: overrides },
          ]);
        });
      }}
    >
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="store-profile">Store profile</FieldLabel>
          <Select value={profile} onValueChange={(v) => setProfile(v as StoreProfile)} disabled={disabled}>
            <SelectTrigger id="store-profile" className="w-full sm:w-64">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STORE_PROFILES.map((p) => (
                <SelectItem key={p} value={p}>
                  {STORE_PROFILE_LABELS[p]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldDescription>Changes the layout only. Your own changes below are kept until you reset.</FieldDescription>
        </Field>

        <FieldSet disabled={disabled}>
          <FieldLegend>Catalog columns and labels</FieldLegend>
          {CATALOG_COLUMNS.map((column) => (
            <Field key={column} orientation="horizontal">
              <Checkbox
                id={`column-${column}`}
                aria-label={`Show ${CATALOG_COLUMN_LABELS[column]}`}
                checked={resolved.columns.includes(column)}
                onCheckedChange={(checked) => setColumn(column, checked === true)}
                disabled={disabled}
              />
              <FieldLabel htmlFor={`column-${column}`} className="w-32">
                {CATALOG_COLUMN_LABELS[column]}
              </FieldLabel>
              <Input
                aria-label={`Label for ${CATALOG_COLUMN_LABELS[column]}`}
                placeholder={CATALOG_COLUMN_LABELS[column]}
                maxLength={40}
                value={overrides.fieldLabels?.[column] ?? ""}
                onChange={(event) => setLabel(column, event.target.value)}
              />
            </Field>
          ))}
        </FieldSet>

        <FieldSet disabled={disabled}>
          <FieldLegend>Dashboard card order</FieldLegend>
          <ol className="flex flex-col gap-1">
            {resolved.dashboardCards.map((card, index) => (
              <li key={card} className="flex items-center gap-1">
                <span className="flex-1">{DASHBOARD_CARD_LABELS[card]}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Move ${DASHBOARD_CARD_LABELS[card]} up`}
                  disabled={disabled || index === 0}
                  onClick={() => moveCard(index, index - 1)}
                >
                  <ArrowUpIcon />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Move ${DASHBOARD_CARD_LABELS[card]} down`}
                  disabled={disabled || index === resolved.dashboardCards.length - 1}
                  onClick={() => moveCard(index, index + 1)}
                >
                  <ArrowDownIcon />
                </Button>
              </li>
            ))}
          </ol>
        </FieldSet>

        {canManage ? (
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save profile"}
            </Button>
            <ConfirmDialog
              title="Reset to preset?"
              description="Removes your column, label and card order changes for this store only."
              confirmLabel="Reset"
              trigger={
                <Button type="button" variant="outline" disabled={pending}>
                  Reset to preset
                </Button>
              }
              onConfirm={async () => {
                const ok = await save([{ key: "store.profile_overrides", value: null }]);
                if (ok) setOverrides({});
                return ok;
              }}
            />
          </div>
        ) : null}
      </FieldGroup>
    </form>
  );
}
