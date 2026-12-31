// Single source of permissions and the role map (spec 05 §3). Client-safe.
import type { OrgRole } from "@/core/tenancy/types";

const ALL = ["owner", "admin", "manager", "cashier", "viewer"] as const;
const ADMINS = ["owner", "admin"] as const;
const STAFF = ["owner", "admin", "manager"] as const;
const WRITERS = ["owner", "admin", "manager", "cashier"] as const;
const READERS = ["owner", "admin", "manager", "viewer"] as const;

const MATRIX = {
  "dashboard.view": ALL,
  "catalog.read": ALL,
  "catalog.write": STAFF,
  "stock.read": ALL,
  "stock.adjust": STAFF,
  "stock.count": WRITERS, // cashiers only enter counts
  "cost.view": READERS,
  "party.read": ALL,
  "supplier.write": STAFF,
  "customer.write": WRITERS,
  "purchase.read": READERS,
  "purchase.write": STAFF,
  "purchase.cancel": ADMINS,
  "supplier_payment.write": STAFF,
  "sale.read": ALL, // cashiers: own + today
  "sale.create": WRITERS,
  "sale.discount_override": STAFF,
  "sale.credit_override": ADMINS,
  "sale.return": WRITERS, // cashiers: same day
  "sale.cancel": ADMINS,
  "receipt.write": WRITERS,
  "expense.write": WRITERS, // cashiers: up to the setting limit
  "day.close": WRITERS,
  "day.reopen": ADMINS,
  "documents.backdate": ADMINS,
  "report.view": READERS,
  "report.export": READERS,
  "import.run": ADMINS,
  "media.upload": STAFF,
  "org.users.manage": ADMINS, // admins cannot manage owners (services enforce)
  "org.stores.manage": ADMINS,
  "org.settings.manage": ADMINS,
  "audit.view": ADMINS,
} as const satisfies Record<string, readonly OrgRole[]>;

export type Permission = keyof typeof MATRIX;

export const PERMISSIONS = Object.keys(MATRIX) as Permission[];

const permissionsOf = (role: OrgRole): ReadonlySet<Permission> =>
  new Set(PERMISSIONS.filter((p) => (MATRIX[p] as readonly OrgRole[]).includes(role)));

export const ROLE_PERMISSIONS: Record<OrgRole, ReadonlySet<Permission>> = {
  owner: permissionsOf("owner"),
  admin: permissionsOf("admin"),
  manager: permissionsOf("manager"),
  cashier: permissionsOf("cashier"),
  viewer: permissionsOf("viewer"),
};

export function hasPermission(source: { permissions: ReadonlySet<Permission> }, permission: Permission): boolean {
  return source.permissions.has(permission);
}
