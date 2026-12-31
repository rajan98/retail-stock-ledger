// Client-safe tenancy module types and constants. Core enums (roles, statuses) are in core/tenancy/types.
import { ORG_PAGE_SEGMENTS } from "@/core/tenancy/types";
import type { Entitlements } from "@/core/entitlements/registry";
import type { SettingKey } from "@/core/settings/registry";
import type { stores } from "@/core/tenancy/schema";
import type { GstRegistrationType, MembershipStatus, OrgRole, OrgStatus } from "@/core/tenancy/types";

/** Static routes beside `/app/[orgSlug]`, which a slug would otherwise shadow. */
export const RESERVED_ORG_SLUGS: readonly string[] = ["new", "no-access"];
/** Org pages beside `/app/[orgSlug]/[storeCode]`, plus `new` for create routes. */
export const RESERVED_STORE_CODES: readonly string[] = [...ORG_PAGE_SEGMENTS, "new"];

export const GST_TYPE_LABELS: Record<GstRegistrationType, string> = {
  regular: "Regular",
  composition: "Composition",
  unregistered: "Unregistered",
};

/** GST state codes (first two digits of a GSTIN). */
export const GST_STATES: Record<string, string> = {
  "01": "Jammu and Kashmir",
  "02": "Himachal Pradesh",
  "03": "Punjab",
  "04": "Chandigarh",
  "05": "Uttarakhand",
  "06": "Haryana",
  "07": "Delhi",
  "08": "Rajasthan",
  "09": "Uttar Pradesh",
  "10": "Bihar",
  "11": "Sikkim",
  "12": "Arunachal Pradesh",
  "13": "Nagaland",
  "14": "Manipur",
  "15": "Mizoram",
  "16": "Tripura",
  "17": "Meghalaya",
  "18": "Assam",
  "19": "West Bengal",
  "20": "Jharkhand",
  "21": "Odisha",
  "22": "Chhattisgarh",
  "23": "Madhya Pradesh",
  "24": "Gujarat",
  "26": "Dadra and Nagar Haveli and Daman and Diu",
  "27": "Maharashtra",
  "29": "Karnataka",
  "30": "Goa",
  "31": "Lakshadweep",
  "32": "Kerala",
  "33": "Tamil Nadu",
  "34": "Puducherry",
  "35": "Andaman and Nicobar Islands",
  "36": "Telangana",
  "37": "Andhra Pradesh",
  "38": "Ladakh",
  "97": "Other Territory",
};

export type Store = typeof stores.$inferSelect;

export type StoreRef = { id: string; code: string; name: string };

export type Organization = {
  id: string;
  name: string;
  slug: string;
  legalName: string | null;
  gstin: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  status: OrgStatus;
  trialEndsAt: Date | null;
  /** Platform notes; null unless the reader is the super admin. */
  notes: string | null;
  createdAt: Date;
};

export type OrgUsage = { activeStores: number; activeUsers: number };

export type OrganizationDetail = {
  organization: Organization;
  entitlements: Entitlements;
  usage: OrgUsage;
};

export type OrganizationListItem = {
  id: string;
  name: string;
  slug: string;
  status: OrgStatus;
  trialEndsAt: Date | null;
  createdAt: Date;
  storesUsed: number;
  storesMax: number;
  usersUsed: number;
  usersMax: number;
  /** Latest audit entry of the organization. */
  lastActivityAt: Date | null;
};

export type MemberListItem = {
  membershipId: string;
  userId: string;
  name: string;
  email: string;
  role: OrgRole;
  status: MembershipStatus;
  allStores: boolean;
  /** Assigned stores; empty when `allStores`. */
  stores: StoreRef[];
  /** The account is disabled by the platform, whatever the membership status says. */
  userDisabled: boolean;
  lastLoginAt: Date | null;
  isSelf: boolean;
  /** The reader may change role, store access and status (owner rule). */
  canManage: boolean;
  /** The reader may set a new password (spec 05 §1.1). */
  canSetPassword: boolean;
};

export type SettingFormItem = {
  key: SettingKey;
  label: string;
  /** `org` keys can only be set at organization level. */
  scope: "org" | "store";
  /** Effective value at this level (store → organization → default). */
  value: unknown;
  /** Value stored at exactly this level, or null when inherited. */
  ownValue: unknown;
  defaultValue: unknown;
};
