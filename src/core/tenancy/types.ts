// Client-safe tenancy enumerations (spec 02, 05).
export const ORG_STATUSES = ["trial", "active", "suspended"] as const;
export type OrgStatus = (typeof ORG_STATUSES)[number];

export const ORG_ROLES = ["owner", "admin", "manager", "cashier", "viewer"] as const;
export type OrgRole = (typeof ORG_ROLES)[number];

export const MEMBERSHIP_STATUSES = ["active", "disabled"] as const;
export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];

export const GST_REGISTRATION_TYPES = ["regular", "composition", "unregistered"] as const;
export type GstRegistrationType = (typeof GST_REGISTRATION_TYPES)[number];

/** Store codes appear in URLs. */
export const STORE_CODE_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$/;
/** Organization slugs appear in URLs. */
export const ORG_SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$/;

/** Pages under `/app/[orgSlug]` that sit where a store code would, so they cannot be store codes. */
export const ORG_PAGE_SEGMENTS: readonly string[] = ["settings", "overview"];
