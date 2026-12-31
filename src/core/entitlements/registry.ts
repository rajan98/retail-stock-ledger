// Per-organization limits and features set by the super admin (spec 05 §4). Client-safe.
export const ENTITLEMENTS = {
  "stores.max": { type: "int", default: 1, label: "Maximum stores" },
  "users.max": { type: "int", default: 3, label: "Maximum users" },
  "ledger.internal": { type: "bool", default: false, label: "Owner-only internal entries" },
  "media.item_images": { type: "bool", default: false, label: "Item images" },
  "media.attachments": { type: "bool", default: false, label: "Bill and expense attachments" },
  "media.storage_mb": { type: "int", default: 0, label: "Storage quota (MB)" },
  "sales.customer_credit": { type: "bool", default: true, label: "Customer credit (khata)" },
  "sales.gst_invoice": { type: "bool", default: true, label: "GST tax invoices" },
  "sales.daily_summary": { type: "bool", default: true, label: "Daily summary entry" },
  "import.enabled": { type: "bool", default: true, label: "Data import" },
  "reports.advanced": { type: "bool", default: true, label: "Advanced reports" },
} as const;

export type EntitlementKey = keyof typeof ENTITLEMENTS;
type KeysOfType<T> = { [K in EntitlementKey]: (typeof ENTITLEMENTS)[K]["type"] extends T ? K : never }[EntitlementKey];
export type IntEntitlementKey = KeysOfType<"int">;
export type BoolEntitlementKey = KeysOfType<"bool">;

export type Entitlements = { [K in IntEntitlementKey]: number } & { [K in BoolEntitlementKey]: boolean };

export const ENTITLEMENT_KEYS = Object.keys(ENTITLEMENTS) as EntitlementKey[];

export function defaultEntitlements(): Entitlements {
  return Object.fromEntries(ENTITLEMENT_KEYS.map((k) => [k, ENTITLEMENTS[k].default])) as Entitlements;
}
