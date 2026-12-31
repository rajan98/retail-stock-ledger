import "server-only";
import { unstable_rethrow } from "next/navigation";
import type { Permission } from "@/core/auth/permissions";
import type { RequestContext, UserContext } from "@/core/context";
import type { BoolEntitlementKey } from "@/core/entitlements";
import { getEnv } from "@/core/env";
import { AppError, ERROR_STATUS, toActionResult } from "@/core/errors";
import { authorizeTenant, authorizeUser } from "./define-action";

type Params = Record<string, string>;
type Segment = { params: Promise<Params> };

type RouteOptions =
  | {
      scope: "org" | "store";
      permission: Permission;
      entitlement?: BoolEntitlementKey;
      handler: (ctx: RequestContext, request: Request, params: Params) => Promise<Response>;
    }
  | {
      scope: "platform" | "user";
      handler: (ctx: UserContext, request: Request, params: Params) => Promise<Response>;
    };

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

const isTenantRoute = (options: RouteOptions): options is Extract<RouteOptions, { permission: Permission }> =>
  options.scope === "org" || options.scope === "store";

/**
 * The only way to write authenticated route handlers. Tenant routes live under `[orgSlug]`/`[storeCode]`.
 * Mutating methods require a same-origin request.
 */
export function defineRoute(options: RouteOptions) {
  return async (request: Request, segment?: Segment): Promise<Response> => {
    let requestId: string | undefined;
    try {
      const safe = SAFE_METHODS.has(request.method);
      if (!safe && request.headers.get("origin") !== new URL(getEnv().NEXT_PUBLIC_SITE_URL).origin) {
        throw new AppError("FORBIDDEN", "Cross-origin request refused.");
      }
      const params = (await segment?.params) ?? {};
      const user = await authorizeUser(options.scope);
      requestId = user.requestId;
      if (isTenantRoute(options)) {
        const tenant = { orgSlug: params.orgSlug ?? "", storeCode: params.storeCode };
        const ctx = await authorizeTenant(user, options.scope, tenant, { ...options, readOnly: safe });
        return await options.handler(ctx, request, params);
      }
      return await options.handler(user, request, params);
    } catch (error) {
      unstable_rethrow(error);
      const result = toActionResult(error, { requestId });
      const status = result.ok ? 500 : ERROR_STATUS[result.error.code];
      return Response.json(result, { status });
    }
  };
}
