// Identity tables (Better Auth models), rate limiting and restricted-view access (spec 05, spec 11 §5).
// TS keys match Better Auth field names; columns are snake_case. updated_at triggers come from a custom migration.
import { sql } from "drizzle-orm";
import { bigint, boolean, check, index, integer, text, unique, uuid } from "drizzle-orm/pg-core";
import { enumCheck, enumText, id, stdColumns, ts } from "@/core/db/columns";
import { rsl } from "@/core/db/rsl-schema";
import { LEDGER_UNLOCK_PURPOSES, PLATFORM_ROLES, UNLOCKED_VIEWS, USER_STATUSES } from "./types";

export const users = rsl.table(
  "rsl_users",
  {
    id: id(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text("image"),
    platformRole: enumText("platform_role", PLATFORM_ROLES),
    status: enumText("status", USER_STATUSES).notNull().default("active"),
    lastLoginAt: ts("last_login_at"),
    ...stdColumns(),
  },
  (t) => [
    unique("rsl_uq_users_email").on(t.email),
    check("rsl_ck_users_email_lower", sql`${t.email} = lower(${t.email})`),
    enumCheck("rsl_ck_users_platform_role", t.platformRole, PLATFORM_ROLES),
    enumCheck("rsl_ck_users_status", t.status, USER_STATUSES),
  ],
);

export const authSessions = rsl.table(
  "rsl_auth_sessions",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token: text("token").notNull(),
    expiresAt: ts("expires_at").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [unique("rsl_uq_auth_sessions_token").on(t.token), index("rsl_idx_auth_sessions_user_id").on(t.userId)],
);

export const authAccounts = rsl.table(
  "rsl_auth_accounts",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    password: text("password"),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: ts("access_token_expires_at"),
    refreshTokenExpiresAt: ts("refresh_token_expires_at"),
    scope: text("scope"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    unique("rsl_uq_auth_accounts_provider_account").on(t.providerId, t.accountId),
    index("rsl_idx_auth_accounts_user_id").on(t.userId),
  ],
);

export const authVerifications = rsl.table(
  "rsl_auth_verifications",
  {
    id: id(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: ts("expires_at").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("rsl_idx_auth_verifications_identifier").on(t.identifier)],
);

/** Fixed-window counters for Better Auth's limiter and core/auth/rate-limit.ts. */
export const authRateLimits = rsl.table(
  "rsl_auth_rate_limits",
  {
    id: id(),
    key: text("key").notNull(),
    count: integer("count").notNull(),
    lastRequest: bigint("last_request", { mode: "number" }).notNull(),
  },
  (t) => [unique("rsl_uq_auth_rate_limits_key").on(t.key)],
);

export const ownerPins = rsl.table(
  "rsl_owner_pins",
  {
    id: id(),
    orgId: uuid("org_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    pinHash: text("pin_hash").notNull(),
    failedAttempts: integer("failed_attempts").notNull().default(0),
    windowStartedAt: ts("window_started_at"),
    lockedUntil: ts("locked_until"),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [unique("rsl_uq_owner_pins_org_user").on(t.orgId, t.userId)],
);

export const ledgerUnlocks = rsl.table(
  "rsl_ledger_unlocks",
  {
    id: id(),
    orgId: uuid("org_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => authSessions.id, { onDelete: "cascade" }),
    // Null only for an organization overview grant; never a wildcard.
    storeId: uuid("store_id"),
    purpose: enumText("purpose", LEDGER_UNLOCK_PURPOSES).notNull(),
    // The view picked after unlocking; kept server-side, never in the URL or browser storage.
    view: enumText("view", UNLOCKED_VIEWS).notNull().default("internal"),
    createdAt: ts("created_at").notNull().defaultNow(),
    expiresAt: ts("expires_at").notNull(),
    revokedAt: ts("revoked_at"),
  },
  (t) => [
    enumCheck("rsl_ck_ledger_unlocks_purpose", t.purpose, LEDGER_UNLOCK_PURPOSES),
    enumCheck("rsl_ck_ledger_unlocks_view", t.view, UNLOCKED_VIEWS),
    index("rsl_idx_ledger_unlocks_session_id").on(t.sessionId),
    index("rsl_idx_ledger_unlocks_org_user").on(t.orgId, t.userId),
  ],
);
