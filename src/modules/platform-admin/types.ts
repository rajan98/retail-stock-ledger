// Client-safe types and constants of the platform console.
import type { PlatformRole, UserStatus } from "@/core/auth/types";
import type { OrgStatus } from "@/core/tenancy/types";

/** The platform console is not tied to a store, so instants are shown in Indian time. */
export const PLATFORM_TIME_ZONE = "Asia/Kolkata";

export const PLATFORM_PAGE_SIZE = 20;

export type OrgStatusCounts = Record<OrgStatus, number>;

export type PlatformUserListItem = {
  id: string;
  name: string;
  email: string;
  platformRole: PlatformRole | null;
  status: UserStatus;
  lastLoginAt: Date | null;
  /** Organizations with an active membership. */
  orgCount: number;
  isSelf: boolean;
};

/** One audit row without its before/after payloads. */
export type AuditListItem = {
  id: string;
  createdAt: Date;
  action: string;
  summary: string;
  /** Null when the actor is unknown (e.g. a script). */
  actorName: string | null;
  actorEmail: string | null;
  orgId: string | null;
  orgName: string | null;
};

export type OwnerPinItem = {
  userId: string;
  name: string;
  email: string;
  hasPin: boolean;
};
