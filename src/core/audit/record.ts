import "server-only";
import type { Db, EntryVisibility, Tx } from "@/core/db";
import { auditLogs } from "./schema";

export type AuditActor = {
  userId: string | null;
  orgId?: string | null;
  storeId?: string | null;
  requestId?: string;
  ip?: string;
  userAgent?: string | null;
};

export type AuditEvent = {
  /** `<entity>.<verb>`, e.g. `store.create`. */
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: string;
  before?: unknown;
  after?: unknown;
  orgId?: string | null;
  storeId?: string | null;
  entryVisibility?: EntryVisibility;
};

// Keys whose values must never reach the audit log ("pincode" is not a PIN).
const SECRET_KEY = /password|secret|token|hash|^(owner_?)?pin$/i;

function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value instanceof Date || typeof value !== "object" || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, SECRET_KEY.test(k) ? "[redacted]" : redact(v)]));
}

/** Writes one append-only audit row. Call inside the mutation's transaction. */
export async function recordAudit(db: Db | Tx, actor: AuditActor, event: AuditEvent): Promise<void> {
  await db.insert(auditLogs).values({
    orgId: event.orgId !== undefined ? event.orgId : (actor.orgId ?? null),
    storeId: event.storeId !== undefined ? event.storeId : (actor.storeId ?? null),
    actorUserId: actor.userId,
    action: event.action,
    entityType: event.entityType,
    entityId: event.entityId ?? null,
    summary: event.summary,
    before: event.before === undefined ? null : redact(event.before),
    after: event.after === undefined ? null : redact(event.after),
    requestId: actor.requestId ?? null,
    ip: actor.ip ?? null,
    userAgent: actor.userAgent ?? null,
    entryVisibility: event.entryVisibility ?? "authorized",
  });
}
