import "server-only";
import { eq } from "drizzle-orm";
import type { Db, Tx } from "@/core/db";
import { AppError } from "@/core/errors";
import {
  defaultEntitlements,
  ENTITLEMENTS,
  type BoolEntitlementKey,
  type EntitlementKey,
  type Entitlements,
  type IntEntitlementKey,
} from "./registry";
import { orgEntitlements } from "./schema";

/** The organization's effective entitlements (stored values over registry defaults). */
export async function getEntitlements(db: Db | Tx, orgId: string): Promise<Entitlements> {
  const rows = await db.select().from(orgEntitlements).where(eq(orgEntitlements.orgId, orgId));
  const result: Record<string, number | boolean> = defaultEntitlements();
  for (const row of rows) {
    if (!(row.key in ENTITLEMENTS)) continue;
    const stored = ENTITLEMENTS[row.key as EntitlementKey].type === "int" ? row.intValue : row.boolValue;
    if (stored !== null) result[row.key] = stored;
  }
  return result as Entitlements;
}

/** Stores one entitlement. Callers authorize (super admin) and audit. */
export async function setEntitlement(
  db: Db | Tx,
  orgId: string,
  key: EntitlementKey,
  value: number | boolean,
  actorUserId: string,
): Promise<void> {
  const isInt = ENTITLEMENTS[key].type === "int";
  if (isInt ? !Number.isSafeInteger(value) || (value as number) < 0 : typeof value !== "boolean") {
    throw new AppError("VALIDATION", `Invalid value for ${key}`);
  }
  const values = {
    intValue: isInt ? (value as number) : null,
    boolValue: isInt ? null : (value as boolean),
    updatedBy: actorUserId,
  };
  await db
    .insert(orgEntitlements)
    .values({ orgId, key, ...values })
    .onConflictDoUpdate({ target: [orgEntitlements.orgId, orgEntitlements.key], set: values });
}

export function hasFeature(ctx: { entitlements: Entitlements }, key: BoolEntitlementKey): boolean {
  return ctx.entitlements[key];
}

/** Throws `FEATURE_DISABLED` unless the feature is on for the organization. */
export function requireEntitlement(ctx: { entitlements: Entitlements }, key: BoolEntitlementKey): void {
  if (!ctx.entitlements[key]) {
    throw new AppError("FEATURE_DISABLED", `${ENTITLEMENTS[key].label} is not enabled for your organization.`);
  }
}

export function getLimit(ctx: { entitlements: Entitlements }, key: IntEntitlementKey): number {
  return ctx.entitlements[key];
}
