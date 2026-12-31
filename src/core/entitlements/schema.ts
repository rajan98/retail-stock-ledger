import { boolean, integer, text, unique, uuid } from "drizzle-orm/pg-core";
import { id, ts } from "@/core/db/columns";
import { rsl } from "@/core/db/rsl-schema";
import { organizations } from "@/core/tenancy/schema";

export const orgEntitlements = rsl.table(
  "rsl_org_entitlements",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    key: text("key").notNull(),
    boolValue: boolean("bool_value"),
    intValue: integer("int_value"),
    updatedBy: uuid("updated_by"),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [unique("rsl_uq_org_entitlements_org_key").on(t.orgId, t.key)],
);
