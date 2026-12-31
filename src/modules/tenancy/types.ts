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

export { GST_STATES } from "@/core/tenancy/types";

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
