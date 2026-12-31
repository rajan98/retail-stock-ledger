// Enumerations shared by auth schema, services and UI. Client-safe.
export const PLATFORM_ROLES = ["super_admin"] as const;
export type PlatformRole = (typeof PLATFORM_ROLES)[number];

export const USER_STATUSES = ["active", "disabled"] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const LEDGER_UNLOCK_PURPOSES = ["views", "complete_export", "day_reconciliation"] as const;
export type LedgerUnlockPurpose = (typeof LEDGER_UNLOCK_PURPOSES)[number];

/** Which entries a request sees (spec 11 §1). */
export const ENTRY_VIEWS = ["authorized", "internal", "consolidated"] as const;
export type EntryView = (typeof ENTRY_VIEWS)[number];

/** Views an owner can switch to after entering the PIN. */
export const UNLOCKED_VIEWS = ["internal", "consolidated"] as const;
export type UnlockedView = (typeof UNLOCKED_VIEWS)[number];
