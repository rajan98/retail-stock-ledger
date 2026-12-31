// Search and filter conditions shared by the supplier and customer lists and pickers.
import "server-only";
import { eq, ilike, or, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { z } from "zod";
import { containsPattern } from "@/core/db/like";

export const isId = (value: string): boolean => z.uuid().safeParse(value).success;

/** `active` or `inactive`; any other value does not filter. */
export function statusFilter(column: AnyPgColumn, status: string | undefined): SQL | undefined {
  return status === "active" || status === "inactive" ? eq(column, status === "active") : undefined;
}

/** Text columns contain the search, or the phone does when it looks like a number (spaces and hyphens ignored). */
export function partySearch(search: string | undefined, columns: AnyPgColumn[], phone: AnyPgColumn): SQL | undefined {
  const term = search?.trim();
  if (!term) return undefined;
  const digits = /^[+\d -]+$/.test(term) ? term.replace(/[ -]/g, "") : "";
  return or(
    ...columns.map((column) => ilike(column, containsPattern(term))),
    digits ? sql`regexp_replace(${phone}, '[ -]', '', 'g') ilike ${containsPattern(digits)}` : undefined,
  );
}

/** Names that start with the search come first. */
export function prefixFirst(column: AnyPgColumn, search: string): SQL {
  return sql`case when ${column} ilike ${containsPattern(search).slice(1)} then 0 else 1 end`;
}
