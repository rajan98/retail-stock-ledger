import { describe, expect, it } from "vitest";
import {
  CATALOG_COLUMN_LABELS,
  DASHBOARD_CARDS,
  resolveStoreProfile,
  STORE_PROFILES,
  storeProfileOverridesSchema,
} from "../store-profile";

describe("resolveStoreProfile", () => {
  it("applies each preset's columns", () => {
    expect(resolveStoreProfile("general").columns).toEqual(["brand", "pack_size", "unit", "mrp"]);
    expect(resolveStoreProfile("hardware").columns.slice(0, 2)).toEqual(["unit", "pack_conversion"]);
    expect(resolveStoreProfile("paint").columns.slice(0, 2)).toEqual(["shade", "pack_size"]);
    expect(resolveStoreProfile("electronics").columns.slice(0, 2)).toEqual(["sku", "brand"]);
    expect(resolveStoreProfile("custom").columns).toEqual(resolveStoreProfile("general").columns);
    for (const profile of STORE_PROFILES) {
      expect(resolveStoreProfile(profile).fieldLabels).toEqual(CATALOG_COLUMN_LABELS);
      expect(resolveStoreProfile(profile).dashboardCards).toEqual([...DASHBOARD_CARDS]);
    }
  });

  it("lets explicit overrides win and keeps them when the preset changes", () => {
    const overrides = {
      columns: { shade: false, hsn: true },
      fieldLabels: { pack_size: "Size" },
      dashboardCards: ["low_stock", "today_sales"] as const,
    };
    const parsed = storeProfileOverridesSchema.parse(overrides);
    for (const profile of ["paint", "hardware"] as const) {
      const resolved = resolveStoreProfile(profile, parsed);
      expect(resolved.columns).not.toContain("shade");
      expect(resolved.columns).toContain("hsn");
      expect(resolved.fieldLabels.pack_size).toBe("Size");
      expect(resolved.fieldLabels.brand).toBe("Brand");
      expect(resolved.dashboardCards.slice(0, 3)).toEqual(["low_stock", "today_sales", "bill_count"]);
      expect(resolved.dashboardCards).toHaveLength(DASHBOARD_CARDS.length);
    }
    // Resolving never mutates the shared defaults.
    expect(resolveStoreProfile("paint").columns).toContain("shade");
    expect(resolveStoreProfile("paint").fieldLabels.pack_size).toBe("Pack size");
  });

  it("rejects unknown keys and ids", () => {
    for (const invalid of [
      { permissions: ["cost.view"] },
      { columns: { cost: true } },
      { fieldLabels: { name: "Title" } },
      { fieldLabels: { brand: " " } },
      { fieldLabels: { brand: "x".repeat(41) } },
      { dashboardCards: ["profit_of_everything"] },
      { dashboardCards: ["alerts", "alerts"] },
    ]) {
      expect(storeProfileOverridesSchema.safeParse(invalid).success, JSON.stringify(invalid)).toBe(false);
    }
    expect(storeProfileOverridesSchema.parse({})).toEqual({});
  });
});
