import { index, jsonb, text, uuid } from "drizzle-orm/pg-core";
import { entryVisibility, entryVisibilityCheck, id, ts } from "@/core/db/columns";
import { rsl } from "@/core/db/rsl-schema";

// Append-only (trigger). No foreign keys: history must survive whatever happens to the referenced rows.
export const auditLogs = rsl.table(
  "rsl_audit_logs",
  {
    id: id(),
    orgId: uuid("org_id"),
    storeId: uuid("store_id"),
    actorUserId: uuid("actor_user_id"),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id"),
    summary: text("summary").notNull(),
    before: jsonb("before"),
    after: jsonb("after"),
    requestId: text("request_id"),
    ip: text("ip"),
    userAgent: text("user_agent"),
    entryVisibility: entryVisibility(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("rsl_idx_audit_logs_org_created").on(t.orgId, t.createdAt),
    index("rsl_idx_audit_logs_entity").on(t.entityType, t.entityId),
    entryVisibilityCheck("rsl_ck_audit_logs_entry_visibility", t.entryVisibility),
  ],
);
