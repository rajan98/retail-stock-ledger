"use client";

import { useState, useTransition, type FormEvent } from "react";
import { toast } from "sonner";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { ActionResult, FieldErrors } from "@/core/errors";
import type { SettingKey } from "@/core/settings/registry";
import type { SettingFormItem } from "../types";
import { settingsUpdateSchema } from "../validators";
import { FormError } from "@/components/shared/form/form-fields";
import { changedSettings, choiceLabel, describeSetting, settingControl, toFieldText } from "./settings-fields";

export type SettingsValues = z.input<typeof settingsUpdateSchema>;

export type SettingsFormProps = {
  /** Null for the organization level. */
  storeId: string | null;
  items: SettingFormItem[];
  /** For a store: the organization's effective values, used while the store has none of its own. */
  inherited?: Partial<Record<SettingKey, unknown>>;
  onSubmit: (values: SettingsValues) => Promise<ActionResult<unknown>>;
};

const INHERIT = "__inherit";

/** `values.<n>.value` issues of the sent list, by setting key. */
function errorsByKey(sent: { key: SettingKey }[], issues: { index: number; message: string }[]) {
  return Object.fromEntries(issues.flatMap(({ index, message }) => (sent[index] ? [[sent[index].key, message]] : [])));
}

function serverIssues(fieldErrors: FieldErrors) {
  return Object.entries(fieldErrors).flatMap(([path, messages]) => {
    const match = /^values\.(\d+)\./.exec(path);
    return match ? [{ index: Number(match[1]), message: messages[0] ?? "Invalid value" }] : [];
  });
}

/**
 * Preferences of one level, generated from the settings registry. An empty field inherits (store) or uses the default
 * (organization). Remount it (change `key`) when the stored values change.
 */
export function SettingsForm({ storeId, items, inherited, onSubmit }: SettingsFormProps) {
  const [texts, setTexts] = useState<Partial<Record<SettingKey, string>>>(() =>
    Object.fromEntries(items.map((item) => [item.key, toFieldText(item.ownValue)])),
  );
  const [errors, setErrors] = useState<Partial<Record<SettingKey, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const setText = (key: SettingKey, text: string) => setTexts((current) => ({ ...current, [key]: text }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    setErrors({});
    const values = changedSettings(items, texts);
    if (values.length === 0) {
      toast.info("Nothing has changed.");
      return;
    }
    const input = { storeId, values };
    const parsed = settingsUpdateSchema.safeParse(input);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((issue) => ({ index: Number(issue.path[1]), message: issue.message }));
      setErrors(errorsByKey(values, issues));
      return;
    }
    startTransition(async () => {
      const result = await onSubmit(input);
      if (result.ok) {
        toast.success("Preferences saved.");
        return;
      }
      setErrors(errorsByKey(values, serverIssues(result.error.fieldErrors ?? {})));
      setFormError(result.error.message);
      toast.error(result.error.message);
    });
  };

  return (
    <form method="post" onSubmit={submit} noValidate className="max-w-2xl">
      <FieldGroup>
        <FormError message={formError} />
        {items.map((item) => {
          const id = `setting-${item.key}`;
          const control = settingControl(item.key);
          const error = errors[item.key];
          const fallback = storeId ? (inherited?.[item.key] ?? item.defaultValue) : item.defaultValue;
          const fallbackLabel = `${storeId ? "Organization value" : "Default"}: ${describeSetting(item.key, fallback)}`;
          const common = { id, "aria-invalid": Boolean(error) };
          const text = texts[item.key] ?? "";
          return (
            <Field key={item.key} data-invalid={Boolean(error)}>
              <FieldLabel htmlFor={id}>{item.label}</FieldLabel>
              {control.kind === "choice" ? (
                <Select
                  value={text || INHERIT}
                  onValueChange={(value) => setText(item.key, value === INHERIT ? "" : value)}
                >
                  <SelectTrigger {...common} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={INHERIT}>{fallbackLabel}</SelectItem>
                    {control.options.map((option) => (
                      <SelectItem key={String(option)} value={String(option)}>
                        {choiceLabel(option)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : control.kind === "list" ? (
                <Textarea
                  {...common}
                  value={text}
                  placeholder={fallbackLabel}
                  onChange={(event) => setText(item.key, event.target.value)}
                />
              ) : (
                <Input
                  {...common}
                  inputMode={control.kind === "int" ? "numeric" : undefined}
                  value={text}
                  placeholder={fallbackLabel}
                  onChange={(event) => setText(item.key, event.target.value)}
                />
              )}
              {control.kind !== "choice" ? (
                <FieldDescription>
                  {control.kind === "list" ? "Separate words with commas or new lines. " : ""}
                  Leave empty to use the {storeId ? "organization value" : "default"}.
                </FieldDescription>
              ) : null}
              {!storeId && item.scope === "store" ? (
                <FieldDescription>Applies to every store that has no value of its own.</FieldDescription>
              ) : null}
              <FieldError>{error}</FieldError>
            </Field>
          );
        })}
        <Button type="submit" disabled={pending} className="self-start">
          {pending ? "Saving…" : "Save preferences"}
        </Button>
      </FieldGroup>
    </form>
  );
}
