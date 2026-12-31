import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { users } from "@/core/auth/schema";
import { hasPermission } from "@/core/auth/permissions";
import type { RequestContext } from "@/core/context";
import { scopeEntryVisibility, scopeOrg } from "@/core/db/scope";
import { auditLogs } from "./schema";

export type AuditEntry = { id: string; action: string; summary: string; actorName: string | null; createdAt: Date };

/** A document has few entries; the cap only guards against a runaway record. */
const MAX_ENTRIES = 200;

/**
 * Audit rows of one record in the viewer's organization, store (when in one) and entry view, newest first. Empty
 * without `audit.view`.
 */
export async function listEntityAudit(
  ctx: RequestContext,
  entityType: string,
  entityId: string,
): Promise<AuditEntry[]> {
  if (!hasPermission(ctx, "audit.view") || !z.uuid().safeParse(entityId).success) return [];
  return ctx.db
    .select({
      id: auditLogs.id,
      action: auditLogs.action,
      summary: auditLogs.summary,
      actorName: users.name,
      createdAt: auditLogs.createdAt,
    })
    .from(auditLogs)
    .leftJoin(users, eq(users.id, auditLogs.actorUserId))
    .where(
      and(
        scopeOrg(auditLogs, ctx),
        ctx.storeId ? eq(auditLogs.storeId, ctx.storeId) : undefined,
        scopeEntryVisibility(auditLogs, ctx),
        eq(auditLogs.entityType, entityType),
        eq(auditLogs.entityId, entityId),
      ),
    )
    .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
    .limit(MAX_ENTRIES);
}
