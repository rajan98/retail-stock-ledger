// Column helpers for every module's schema.ts (docs/spec/04-database.md §3-4).
// No "server-only" here: drizzle-kit loads schema files (and this one) in plain Node.
import { sql } from "drizzle-orm";
import { check, date, integer, numeric, text, timestamp, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";
import { newId } from "@/core/ids";

/** Document lifecycle. A draft is editable; posted is immutable; cancelled keeps reversal entries. */
export const DOC_STATUSES = ["draft", "posted", "cancelled"] as const;
export type DocStatus = (typeof DOC_STATUSES)[number];

/** Primary key `id`: uuid v7 generated in the app. Foreign keys use drizzle's `uuid("<entity>_id")`. */
export const id = () =>
  uuid("id")
    .primaryKey()
    .$defaultFn(() => newId());

/** Money amount, numeric(14,2). Read and written as a string. */
export const money = (name: string) => numeric(name, { precision: 14, scale: 2 });

/** Rate, unit cost or price, numeric(18,6). */
export const rate = (name: string) => numeric(name, { precision: 18, scale: 6 });

/** Quantity, numeric(14,3). */
export const qty = (name: string) => numeric(name, { precision: 14, scale: 3 });

/** Percent or GST rate, numeric(5,2). */
export const pct = (name: string) => numeric(name, { precision: 5, scale: 2 });

/** Unit conversion factor, numeric(14,6). */
export const factor = (name: string) => numeric(name, { precision: 14, scale: 6 });

/** Business date in the store timezone, as a `YYYY-MM-DD` string. */
export const bizDate = (name: string) => date(name, { mode: "string" });

/** UTC timestamp (timestamptz) as a `Date`. */
export const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

/** Text enumeration typed from an `as const` array. Pair it with `enumCheck` for the DB constraint. */
export const enumText = <const T extends readonly [string, ...string[]]>(name: string, values: T) =>
  text(name, { enum: values });

/**
 * CHECK constraint `column in (values)`. Name it `rsl_ck_<table_without_rsl>_<rule>`.
 * Values are inlined as literals because DDL cannot take query parameters.
 */
export const enumCheck = (constraintName: string, column: AnyPgColumn, values: readonly string[]) => {
  const literals = values.map((value) => `'${value.replaceAll("'", "''")}'`).join(", ");
  return check(constraintName, sql`${column} in (${sql.raw(literals)})`);
};

/**
 * Standard audit columns (`std`). `updated_at` is maintained by the `rsl_trg_<table>_set_updated_at`
 * trigger, which each new table adds in a custom migration.
 * `created_by`/`updated_by` get their foreign key to `rsl_users` once that table exists (P01).
 */
export const stdColumns = () => ({
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
  createdBy: uuid("created_by"),
  updatedBy: uuid("updated_by"),
});

/** Standard document columns (`doc`). Add `enumCheck(..., table.status, DOC_STATUSES)` on the table. */
export const docColumns = () => ({
  status: enumText("status", DOC_STATUSES).notNull().default("draft"),
  docNumber: text("doc_number"),
  postedAt: ts("posted_at"),
  postedBy: uuid("posted_by"),
  cancelledAt: ts("cancelled_at"),
  cancelledBy: uuid("cancelled_by"),
  cancelReason: text("cancel_reason"),
});

/** Optimistic locking counter for masters and drafts (`WHERE version = $expected`). */
export const versionColumn = () => integer("version").notNull().default(1);

/** Visibility class of an entry (spec 11 §5). Chosen at creation and never changed. */
export const ENTRY_VISIBILITIES = ["authorized", "internal"] as const;
export type EntryVisibility = (typeof ENTRY_VISIBILITIES)[number];
export const entryVisibility = () => enumText("entry_visibility", ENTRY_VISIBILITIES).notNull().default("authorized");
export const entryVisibilityCheck = (constraintName: string, column: AnyPgColumn) =>
  enumCheck(constraintName, column, ENTRY_VISIBILITIES);
