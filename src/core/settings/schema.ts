import { jsonb, text, unique, uuid } from "drizzle-orm/pg-core";
import { id, ts } from "@/core/db/columns";
import { rsl } from "@/core/db/rsl-schema";
import { organizations, stores } from "@/core/tenancy/schema";

export const settings = rsl.table(
  "rsl_settings",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    // Null for organization-level values.
    storeId: uuid("store_id").references(() => stores.id),
    key: text("key").notNull(),
    value: jsonb("value").notNull(),
    updatedBy: uuid("updated_by"),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [unique("rsl_uq_settings_org_store_key").on(t.orgId, t.storeId, t.key).nullsNotDistinct()],
);
