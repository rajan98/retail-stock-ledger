import "server-only";
import type { RequestContext } from "@/core/context";

export type AuditEntry = { id: string; action: string; summary: string; actorName: string | null; createdAt: Date };

/** Audit rows of one record in the viewer's organization and entry view, newest first. */
export async function listEntityAudit(
  ctx: RequestContext,
  entityType: string,
  entityId: string,
): Promise<AuditEntry[]> {
  void [ctx, entityType, entityId];
  throw new Error("Not implemented");
}
