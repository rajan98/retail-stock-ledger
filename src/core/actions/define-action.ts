import "server-only";
import { headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import type { z } from "zod";
import type { Permission } from "@/core/auth/permissions";
import { requirePermission } from "@/core/auth/require-permission";
import { buildRequestContext, getUserContext, type RequestContext, type UserContext } from "@/core/context";
import { requireEntitlement, type BoolEntitlementKey } from "@/core/entitlements";
import { AppError, toActionResult, type ActionResult } from "@/core/errors";

export type TenantRef = { orgSlug: string; storeCode?: string };

type Guards = {
  permission: Permission;
  entitlement?: BoolEntitlementKey;
  /** Allowed while the organization is suspended (reads only). */
  readOnly?: boolean;
};

type TenantAction<S extends z.ZodType, R> = Guards & {
  scope: "org" | "store";
  input: S;
  handler: (ctx: RequestContext, input: z.output<S>) => Promise<R>;
};

type PlatformAction<S extends z.ZodType, R> = {
  scope: "platform" | "user";
  input: S;
  handler: (ctx: UserContext, input: z.output<S>) => Promise<R>;
};

/** Signed-in user, or `UNAUTHENTICATED`; `platform` scope additionally needs the super admin. */
export async function authorizeUser(scope: "platform" | "user" | "org" | "store"): Promise<UserContext> {
  // headers() marks the request as dynamic before anything reads the session.
  await headers();
  const user = await getUserContext();
  if (!user) throw new AppError("UNAUTHENTICATED", "Please sign in again.");
  if (scope === "platform" && user.platformRole !== "super_admin") {
    throw new AppError("FORBIDDEN", "Only the platform administrator can do this.");
  }
  return user;
}

/** Membership, store access, org status, permission and entitlement checks for tenant requests. */
export async function authorizeTenant(
  user: UserContext,
  scope: "org" | "store",
  tenant: TenantRef,
  guards: Guards,
): Promise<RequestContext> {
  if (scope === "store" && !tenant?.storeCode) throw new AppError("NOT_FOUND", "Store not found.");
  const ctx = await buildRequestContext(user, String(tenant?.orgSlug), scope === "store" ? tenant.storeCode! : null);
  if (!ctx) throw new AppError("NOT_FOUND", "Not found.");
  if (ctx.orgStatus === "suspended" && !guards.readOnly && ctx.platformRole !== "super_admin") {
    throw new AppError("ORG_SUSPENDED", "This organization is suspended and read-only.");
  }
  requirePermission(ctx, guards.permission);
  if (guards.entitlement) requireEntitlement(ctx, guards.entitlement);
  return ctx;
}

const isTenantAction = <S extends z.ZodType, R>(
  options: TenantAction<S, R> | PlatformAction<S, R>,
): options is TenantAction<S, R> => options.scope === "org" || options.scope === "store";

/**
 * The only way to write server actions: authentication, tenant and role checks, entitlements, input validation
 * and error mapping. Tenant actions are called as `action({ orgSlug, storeCode }, input)`, others as `action(input)`.
 */
export function defineAction<S extends z.ZodType, R>(
  options: TenantAction<S, R>,
): (tenant: TenantRef, input: z.input<S>) => Promise<ActionResult<R>>;
export function defineAction<S extends z.ZodType, R>(
  options: PlatformAction<S, R>,
): (input: z.input<S>) => Promise<ActionResult<R>>;
export function defineAction<S extends z.ZodType, R>(options: TenantAction<S, R> | PlatformAction<S, R>) {
  return async (first: unknown, second?: unknown): Promise<ActionResult<R>> => {
    let requestId: string | undefined;
    try {
      const user = await authorizeUser(options.scope);
      requestId = user.requestId;
      let data: R;
      if (isTenantAction(options)) {
        const ctx = await authorizeTenant(user, options.scope, first as TenantRef, options);
        data = await options.handler(ctx, options.input.parse(second) as z.output<S>);
      } else {
        data = await options.handler(user, options.input.parse(first) as z.output<S>);
      }
      return { ok: true, data };
    } catch (error) {
      unstable_rethrow(error);
      return toActionResult(error, { requestId });
    }
  };
}
