// Shared setup of the tenancy integration tests: real organizations built through the services.
import { getAuth } from "@/core/auth/provider";
import type { RequestContext, UserContext } from "@/core/context";
import { buildRequestContext } from "@/core/context/tenant";
import { getDb } from "@/core/db";
import { newId } from "@/core/ids";
import { createOrganization } from "../service";
import { organizationCreateSchema, memberCreateSchema, storeCreateSchema } from "../validators";

export const PASSWORD = "correct-horse-battery";

export function userContext(userId: string, platformRole: "super_admin" | null = null): UserContext {
  return {
    requestId: newId(),
    ip: "127.0.0.1",
    userAgent: "vitest",
    db: getDb(),
    userId,
    userEmail: `${userId}@example.com`,
    userName: "Test",
    sessionId: newId(),
    platformRole,
  };
}

export async function createSuperAdmin(email = "platform@example.com"): Promise<UserContext> {
  const { id } = await getAuth().createUser(getDb(), {
    name: "Platform",
    email,
    password: PASSWORD,
    platformRole: "super_admin",
  });
  return userContext(id, "super_admin");
}

export const storeInput = (code: string, extra: Record<string, unknown> = {}) =>
  storeCreateSchema.parse({
    code,
    name: code,
    gstRegistrationType: "unregistered",
    docPrefix: code.slice(0, 6),
    ...extra,
  });

export const memberInput = (
  email: string,
  role: string,
  storeIds: string[] = [],
  extra: Record<string, unknown> = {},
) =>
  memberCreateSchema.parse({
    name: email.split("@")[0],
    email,
    password: PASSWORD,
    role,
    allStores: role !== "cashier" && storeIds.length === 0,
    storeIds,
    ...extra,
  });

export function organizationInput(name: string, ownerEmail: string, limits: { stores?: number; users?: number } = {}) {
  return organizationCreateSchema.parse({
    name,
    status: "active",
    entitlements: [
      { key: "stores.max", value: limits.stores ?? 5 },
      { key: "users.max", value: limits.users ?? 10 },
    ],
    firstStore: { code: "main", name: "Main", gstRegistrationType: "unregistered", docPrefix: "MN" },
    owner: { name: "Owner", email: ownerEmail, password: PASSWORD },
  });
}

/** The tenant context a signed-in user gets on an org-level page. */
export async function contextFor(userId: string, orgSlug: string): Promise<RequestContext> {
  const ctx = await buildRequestContext(userContext(userId), orgSlug, null);
  if (!ctx) throw new Error(`No access to ${orgSlug}`);
  return ctx;
}

/** A fresh organization with its owner context and first store. */
export async function setupOrg(
  admin: UserContext,
  name: string,
  ownerEmail: string,
  limits: { stores?: number; users?: number } = {},
) {
  const created = await createOrganization(admin, organizationInput(name, ownerEmail, limits));
  return { ...created, storeId: created.store!.storeId, ctx: await contextFor(created.owner.userId, created.orgSlug) };
}
