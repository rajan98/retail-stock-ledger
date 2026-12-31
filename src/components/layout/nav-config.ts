// The only list of navigation entries (spec 06 §2). Each phase adds its own routes here. Client-safe.
import {
  Building2Icon,
  ClipboardCheckIcon,
  ClipboardPenIcon,
  LayoutDashboardIcon,
  PackageIcon,
  SettingsIcon,
  TagsIcon,
  TruckIcon,
  UsersIcon,
  WalletIcon,
  WarehouseIcon,
  type LucideIcon,
} from "lucide-react";
import type { Permission } from "@/core/auth/permissions";
import type { BoolEntitlementKey, Entitlements } from "@/core/entitlements/registry";
import type { OrgRole } from "@/core/tenancy/types";
import { storePath } from "./store-path";

export type NavTarget = { orgSlug: string; storeCode: string | null };

export type NavItem = {
  key: string;
  label: string;
  icon: LucideIcon;
  /** Null when the link needs a store and the user has none. */
  href: (target: NavTarget) => string | null;
  permission?: Permission;
  entitlement?: BoolEntitlementKey;
  /** Only for these roles, when no permission describes the rule. */
  roles?: readonly OrgRole[];
  /** Active on this URL only, not on its sub-paths. */
  exact?: boolean;
  /** Also shown in the mobile bottom bar (at most 3 entries; "More" is always there). */
  bottomBar?: boolean;
  /** Group heading, e.g. "Sell". Keep entries of one section next to each other. */
  section?: string;
};

export const NAV_ITEMS: readonly NavItem[] = [
  {
    key: "dashboard",
    label: "Dashboard",
    icon: LayoutDashboardIcon,
    href: ({ orgSlug, storeCode }) => (storeCode ? storePath(orgSlug, storeCode) : null),
    permission: "dashboard.view",
    exact: true,
    bottomBar: true,
  },
  {
    key: "overview",
    label: "Overview",
    icon: Building2Icon,
    href: ({ orgSlug }) => `/app/${orgSlug}/overview`,
    roles: ["owner", "admin"],
    bottomBar: true,
  },
  {
    key: "customers",
    label: "Customers",
    icon: UsersIcon,
    href: ({ orgSlug, storeCode }) => (storeCode ? `${storePath(orgSlug, storeCode)}/customers` : null),
    permission: "party.read",
    section: "Sell",
  },
  {
    key: "suppliers",
    label: "Suppliers",
    icon: TruckIcon,
    href: ({ orgSlug, storeCode }) => (storeCode ? `${storePath(orgSlug, storeCode)}/suppliers` : null),
    permission: "party.read",
    section: "Buy",
  },
  {
    key: "items",
    label: "Items",
    icon: PackageIcon,
    href: ({ orgSlug, storeCode }) => (storeCode ? `${storePath(orgSlug, storeCode)}/items` : null),
    permission: "catalog.read",
    section: "Stock",
  },
  {
    key: "stock",
    label: "Stock",
    icon: WarehouseIcon,
    href: ({ orgSlug, storeCode }) => (storeCode ? `${storePath(orgSlug, storeCode)}/stock` : null),
    permission: "stock.read",
    section: "Stock",
    exact: true,
    bottomBar: true,
  },
  {
    key: "adjustments",
    label: "Adjustments",
    icon: ClipboardPenIcon,
    href: ({ orgSlug, storeCode }) => (storeCode ? `${storePath(orgSlug, storeCode)}/stock/adjustments` : null),
    permission: "stock.adjust",
    section: "Stock",
  },
  {
    key: "counts",
    label: "Stock counts",
    icon: ClipboardCheckIcon,
    href: ({ orgSlug, storeCode }) => (storeCode ? `${storePath(orgSlug, storeCode)}/stock/counts` : null),
    permission: "stock.count",
    section: "Stock",
  },
  {
    key: "catalog",
    label: "Catalog setup",
    icon: TagsIcon,
    href: ({ orgSlug, storeCode }) => (storeCode ? `${storePath(orgSlug, storeCode)}/catalog` : null),
    permission: "catalog.write",
    section: "Stock",
  },
  {
    key: "opening-balances",
    label: "Opening balances",
    icon: WalletIcon,
    href: ({ orgSlug, storeCode }) => (storeCode ? `${storePath(orgSlug, storeCode)}/parties/opening-balances` : null),
    permission: "org.settings.manage",
    section: "Money",
  },
  {
    key: "settings",
    label: "Settings",
    icon: SettingsIcon,
    href: ({ orgSlug }) => `/app/${orgSlug}/settings`,
    permission: "org.settings.manage",
  },
];

export type NavAccess = { role: OrgRole; permissions: ReadonlySet<Permission>; entitlements: Entitlements };

export type VisibleNavItem = NavItem & { url: string };

/** Entries the user may see, with their URLs. Hiding is not authorization; pages check again on the server. */
export function visibleNavItems(items: readonly NavItem[], access: NavAccess, target: NavTarget): VisibleNavItem[] {
  return items.flatMap((item) => {
    if (item.permission && !access.permissions.has(item.permission)) return [];
    if (item.entitlement && !access.entitlements[item.entitlement]) return [];
    if (item.roles && !item.roles.includes(access.role)) return [];
    const url = item.href(target);
    return url ? [{ ...item, url }] : [];
  });
}

export function isNavItemActive(item: Pick<VisibleNavItem, "url" | "exact">, pathname: string): boolean {
  return pathname === item.url || (!item.exact && pathname.startsWith(`${item.url}/`));
}
