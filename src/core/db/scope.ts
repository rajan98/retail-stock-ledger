import "server-only";
import { and, eq, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { EntryView } from "@/core/auth/types";
import { AppError } from "@/core/errors";

/** Tenant filter for organization-level rows. Mandatory for tenant queries. */
export function scopeOrg(table: { orgId: AnyPgColumn }, ctx: { orgId: string }): SQL {
  return eq(table.orgId, ctx.orgId);
}

/** Tenant filter for store-level rows. Mandatory for tenant queries. */
export function scopeStore(
  table: { orgId: AnyPgColumn; storeId: AnyPgColumn },
  ctx: { orgId: string; storeId: string | null },
): SQL {
  if (!ctx.storeId) throw new AppError("INTERNAL", "scopeStore() needs a store context");
  return and(eq(table.orgId, ctx.orgId), eq(table.storeId, ctx.storeId))!;
}

/** Restricts entries to the request's view (spec 11). `consolidated` sees both classes. */
export function scopeEntryVisibility(
  table: { entryVisibility: AnyPgColumn },
  ctx: { entryView: EntryView },
): SQL | undefined {
  return ctx.entryView === "consolidated" ? undefined : eq(table.entryVisibility, ctx.entryView);
}
