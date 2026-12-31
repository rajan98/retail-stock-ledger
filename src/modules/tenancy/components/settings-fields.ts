// Turns the settings registry into form controls. Client-safe and free of React, so it is unit tested.
import { z } from "zod";
import { SETTINGS, type SettingKey } from "@/core/settings/registry";

/** Keys edited by the store profile form, not by the generated preferences form. */
export const PROFILE_SETTING_KEYS: readonly SettingKey[] = ["store.profile", "store.profile_overrides"];

export type SettingControl =
  { kind: "choice"; options: (string | number | boolean)[] } | { kind: "int" } | { kind: "text" } | { kind: "list" };

export function settingControl(key: SettingKey): SettingControl {
  const schema: z.ZodType = SETTINGS[key].schema;
  if (schema instanceof z.ZodBoolean) return { kind: "choice", options: [true, false] };
  if (schema instanceof z.ZodEnum) return { kind: "choice", options: schema.options as string[] };
  if (schema instanceof z.ZodUnion) {
    const options = schema.options as unknown as { value: string | number }[];
    return { kind: "choice", options: options.map((option) => option.value) };
  }
  if (schema instanceof z.ZodNumber) return { kind: "int" };
  if (schema instanceof z.ZodArray) return { kind: "list" };
  return { kind: "text" };
}

const CHOICE_LABELS: Record<string, string> = {
  true: "Yes",
  false: "No",
  block: "Block",
  warn: "Warn",
  allow: "Allow",
  nearest_rupee: "Nearest rupee",
  none: "No round-off",
  58: "58 mm",
  80: "80 mm",
};

export const choiceLabel = (option: string | number | boolean): string =>
  CHOICE_LABELS[String(option)] ?? String(option);

/** A value as text of its control; "" means not set. */
export function toFieldText(value: unknown): string {
  if (value === null || value === undefined) return "";
  return Array.isArray(value) ? value.join(", ") : String(value);
}

/** A value for people, e.g. in "Default: Warn". */
export function describeSetting(key: SettingKey, value: unknown): string {
  const text = toFieldText(value);
  if (!text) return "none";
  return settingControl(key).kind === "choice" ? choiceLabel(text) : text;
}

/**
 * The value to save for the typed text: null clears it (inherit or default). Text that cannot be converted is
 * returned as is, so the setting's schema rejects it.
 */
export function fromFieldText(key: SettingKey, text: string): unknown {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const control = settingControl(key);
  if (control.kind === "choice") return control.options.find((option) => String(option) === trimmed) ?? trimmed;
  if (control.kind === "int") return /^-?\d+$/.test(trimmed) ? Number(trimmed) : trimmed;
  if (control.kind === "list") {
    const words = trimmed
      .split(/[,\n]/)
      .map((word) => word.trim())
      .filter(Boolean);
    return words.length > 0 ? [...new Set(words)] : null;
  }
  return trimmed;
}

/** Only the settings whose typed text differs from what is stored at this level. */
export function changedSettings(
  items: { key: SettingKey; ownValue: unknown }[],
  texts: Partial<Record<SettingKey, string>>,
): { key: SettingKey; value: unknown }[] {
  return items.flatMap(({ key, ownValue }) => {
    const value = fromFieldText(key, texts[key] ?? "");
    const before = ownValue === null || ownValue === undefined ? null : ownValue;
    return JSON.stringify(value) === JSON.stringify(before) ? [] : [{ key, value }];
  });
}
