import "server-only";
import { AppError } from "@/core/errors";
import { hasPermission, type Permission } from "./permissions";

/** Throws `FORBIDDEN` unless the request context grants `permission`. */
export function requirePermission(ctx: { permissions: ReadonlySet<Permission> }, permission: Permission): void {
  if (!hasPermission(ctx, permission)) throw new AppError("FORBIDDEN", "You do not have permission to do this.");
}
