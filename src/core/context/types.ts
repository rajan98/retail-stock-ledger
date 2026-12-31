import "server-only";
import type { PlatformRole, EntryView } from "@/core/auth/types";
import type { Permission } from "@/core/auth/permissions";
import type { Db } from "@/core/db";
import type { Entitlements } from "@/core/entitlements/registry";
import type { OrgRole, OrgStatus } from "@/core/tenancy/types";

export type RequestInfo = { requestId: string; ip: string; userAgent: string | null };

/** A signed-in request without a tenant (platform console, account pages). */
export type UserContext = RequestInfo & {
  db: Db;
  userId: string;
  userEmail: string;
  userName: string;
  sessionId: string;
  platformRole: PlatformRole | null;
};

/** A signed-in request inside an organization, optionally inside one store. */
export type RequestContext = UserContext & {
  orgId: string;
  orgSlug: string;
  orgName: string;
  orgStatus: OrgStatus;
  trialEndsAt: Date | null;
  storeId: string | null;
  storeCode: string | null;
  storeName: string | null;
  storeTimezone: string;
  role: OrgRole;
  allStores: boolean;
  permissions: ReadonlySet<Permission>;
  entitlements: Entitlements;
  entryView: EntryView;
};
