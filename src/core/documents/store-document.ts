// Row lock, version check and versioned update shared by the store-level documents (spec 02 §3, spec 04 §4).
import "server-only";
import { and, eq, type InferInsertModel, type InferSelectModel } from "drizzle-orm";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";
import type { EntryView } from "@/core/auth/types";
import type { Tx } from "@/core/db";
import { scopeEntryVisibility, scopeStore } from "@/core/db/scope";
import { AppError } from "@/core/errors";

type StoreDocumentTable = PgTable & {
  id: AnyPgColumn;
  orgId: AnyPgColumn;
  storeId: AnyPgColumn;
  entryVisibility: AnyPgColumn;
  version: AnyPgColumn;
};

type Scope = { orgId: string; storeId: string | null; userId: string | null; entryView: EntryView };

/** The document of this store and entry view, row-locked until commit, or `NOT_FOUND`. */
export async function lockStoreDocument<T extends StoreDocumentTable>(
  tx: Tx,
  table: T,
  ctx: Scope,
  id: string,
  label: string,
): Promise<InferSelectModel<T>> {
  const source = table as StoreDocumentTable;
  const [row] = await tx
    .select()
    .from(source)
    .where(and(scopeStore(source, ctx), scopeEntryVisibility(source, ctx), eq(source.id, id)))
    .for("update");
  if (!row) throw new AppError("NOT_FOUND", `${label} not found.`);
  return row as InferSelectModel<T>;
}

/** Optimistic locking: the caller must have seen the current version. */
export function assertDocumentVersion(row: { version: number }, version: number): void {
  if (row.version !== version) {
    throw new AppError("CONFLICT", "This document was changed after you opened it. Reload and try again.");
  }
}

/** Updates a locked document, bumping its version; returns the new version. */
export async function updateStoreDocument<T extends StoreDocumentTable>(
  tx: Tx,
  table: T,
  ctx: Scope,
  row: { id: string; version: number },
  values: Partial<InferInsertModel<T>>,
): Promise<number> {
  const source = table as StoreDocumentTable;
  const version = row.version + 1;
  await tx
    .update(source)
    .set({ ...values, version, updatedBy: ctx.userId } as Record<string, unknown>)
    .where(and(scopeStore(source, ctx), eq(source.id, row.id)));
  return version;
}
