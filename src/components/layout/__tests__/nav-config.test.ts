import { describe, expect, it } from "vitest";
import { ROLE_PERMISSIONS } from "@/core/auth/permissions";
import { defaultEntitlements } from "@/core/entitlements/registry";
import type { OrgRole } from "@/core/tenancy/types";
import { isNavItemActive, NAV_ITEMS, visibleNavItems, type NavItem } from "../nav-config";

const access = (role: OrgRole) => ({ role, permissions: ROLE_PERMISSIONS[role], entitlements: defaultEntitlements() });
const target = { orgSlug: "acme", storeCode: "main" };
const keys = (items: { key: string }[]) => items.map((item) => item.key);

describe("visibleNavItems", () => {
  it.each([
    [
      "owner",
      [
        "dashboard",
        "overview",
        "customers",
        "suppliers",
        "items",
        "stock",
        "adjustments",
        "counts",
        "catalog",
        "opening-balances",
        "settings",
      ],
    ],
    [
      "admin",
      [
        "dashboard",
        "overview",
        "customers",
        "suppliers",
        "items",
        "stock",
        "adjustments",
        "counts",
        "catalog",
        "opening-balances",
        "settings",
      ],
    ],
    ["manager", ["dashboard", "customers", "suppliers", "items", "stock", "adjustments", "counts", "catalog"]],
    ["cashier", ["dashboard", "customers", "suppliers", "items", "stock", "counts"]],
    ["viewer", ["dashboard", "customers", "suppliers", "items", "stock"]],
  ] as const)("shows a %s only their entries", (role, expected) => {
    expect(keys(visibleNavItems(NAV_ITEMS, access(role), target))).toEqual(expected);
  });

  it("drops store links when there is no store", () => {
    const items = visibleNavItems(NAV_ITEMS, access("owner"), { orgSlug: "acme", storeCode: null });
    expect(keys(items)).toEqual(["overview", "settings"]);
  });

  it("hides entries whose entitlement is off", () => {
    const item: NavItem = { ...NAV_ITEMS[0]!, key: "images", entitlement: "media.item_images" };
    expect(visibleNavItems([item], access("owner"), target)).toEqual([]);
  });

  it("keeps the dashboard active only on its own URL", () => {
    expect(isNavItemActive({ url: "/app/acme/main", exact: true }, "/app/acme/main/sales")).toBe(false);
    expect(isNavItemActive({ url: "/app/acme/settings" }, "/app/acme/settings/users")).toBe(true);
    expect(isNavItemActive({ url: "/app/acme/settings" }, "/app/acme/settings-x")).toBe(false);
  });
});
