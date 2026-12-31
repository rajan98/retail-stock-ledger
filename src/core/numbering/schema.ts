// Gap-free document number counters per store, kind and fiscal year (spec 02 §7).
import { sql } from "drizzle-orm";
import { check, integer, text, unique, uuid } from "drizzle-orm/pg-core";
import { enumCheck, enumText, id, ts } from "@/core/db/columns";
import { rsl } from "@/core/db/rsl-schema";
import { DOC_TYPES } from "@/core/documents/types";
import { organizations, stores } from "@/core/tenancy/schema";

export const documentSequences = rsl.table(
  "rsl_document_sequences",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id),
    docType: enumText("doc_type", DOC_TYPES).notNull(),
    /** e.g. `2026-27` */
    fiscalYear: text("fiscal_year").notNull(),
    prefix: text("prefix").notNull(),
    nextValue: integer("next_value").notNull().default(1),
    padLength: integer("pad_length").notNull().default(5),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    unique("rsl_uq_document_sequences_store_type_fy").on(t.storeId, t.docType, t.fiscalYear),
    enumCheck("rsl_ck_document_sequences_doc_type", t.docType, DOC_TYPES),
    check("rsl_ck_document_sequences_next", sql`${t.nextValue} > 0`),
  ],
);
