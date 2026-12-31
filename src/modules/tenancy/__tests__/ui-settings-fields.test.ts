import { describe, expect, it } from "vitest";
import { SETTING_KEYS, SETTINGS } from "@/core/settings/registry";
import {
  changedSettings,
  describeSetting,
  fromFieldText,
  PROFILE_SETTING_KEYS,
  settingControl,
  toFieldText,
} from "../components/settings-fields";
import { settingsUpdateSchema } from "../validators";

describe("settings form controls", () => {
  it("picks a control from each setting's schema", () => {
    expect(settingControl("sales.allow_below_min_price")).toEqual({ kind: "choice", options: [true, false] });
    expect(settingControl("inventory.negative_stock_policy")).toEqual({
      kind: "choice",
      options: ["block", "warn", "allow"],
    });
    expect(settingControl("sales.thermal_width_mm")).toEqual({ kind: "choice", options: [58, 80] });
    expect(settingControl("inventory.dead_stock_days")).toEqual({ kind: "int" });
    expect(settingControl("sales.invoice_number_format")).toEqual({ kind: "text" });
    expect(settingControl("catalog.alias_noise_words")).toEqual({ kind: "list" });
  });

  it("converts every default to text and back to a value the schema accepts", () => {
    for (const key of SETTING_KEYS.filter((k) => !PROFILE_SETTING_KEYS.includes(k))) {
      const value = fromFieldText(key, toFieldText(SETTINGS[key].default));
      // An empty list has no text, so it clears the setting, which means the same default.
      if (value === null) expect(SETTINGS[key].default).toEqual([]);
      else expect(value).toEqual(SETTINGS[key].default);
    }
  });

  it("clears with empty text and splits word lists", () => {
    expect(fromFieldText("inventory.dead_stock_days", "  ")).toBeNull();
    expect(fromFieldText("catalog.alias_noise_words", "paint, ltr\nltr ,")).toEqual(["paint", "ltr"]);
    expect(describeSetting("sales.default_price_includes_tax", false)).toBe("No");
    expect(describeSetting("catalog.alias_noise_words", [])).toBe("none");
  });

  it("leaves unreadable numbers for the schema to reject", () => {
    const values = [
      { key: "inventory.dead_stock_days" as const, value: fromFieldText("inventory.dead_stock_days", "9.5") },
    ];
    expect(settingsUpdateSchema.safeParse({ storeId: null, values }).success).toBe(false);
  });

  it("sends only changed settings, with null for cleared ones", () => {
    const items = [
      { key: "inventory.dead_stock_days" as const, ownValue: 90 },
      { key: "sales.round_off" as const, ownValue: "none" },
      { key: "sales.allow_below_min_price" as const, ownValue: null },
      { key: "catalog.alias_noise_words" as const, ownValue: null },
    ];
    expect(
      changedSettings(items, {
        "inventory.dead_stock_days": "90",
        "sales.round_off": "",
        "sales.allow_below_min_price": "false",
      }),
    ).toEqual([
      { key: "sales.round_off", value: null },
      { key: "sales.allow_below_min_price", value: false },
    ]);
  });
});
