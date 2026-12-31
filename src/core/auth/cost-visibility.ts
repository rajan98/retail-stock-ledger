// Cost and profit fields are hidden from roles without `cost.view` (spec 05 §3).
import "server-only";
import { hasPermission, type Permission } from "./permissions";

/** Returns the rows with `fields` set to null unless the viewer may see costs. */
export function stripCostFields<T extends object, K extends keyof T>(
  ctx: { permissions: ReadonlySet<Permission> },
  rows: T[],
  fields: readonly K[],
): (Omit<T, K> & { [P in K]: T[P] | null })[] {
  if (hasPermission(ctx, "cost.view")) return rows;
  const hidden = Object.fromEntries(fields.map((field) => [field, null]));
  return rows.map((row) => ({ ...row, ...hidden }));
}
