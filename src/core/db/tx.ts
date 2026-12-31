import "server-only";
import { is } from "drizzle-orm";
import { PgTransaction } from "drizzle-orm/pg-core";
import type { Db } from "./client";

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Runs `fn` in a transaction. If `source.db` already is a transaction, `fn` joins it. */
export function withTransaction<T>(source: { db: Db | Tx }, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const { db } = source;
  if (is(db, PgTransaction)) return fn(db as Tx);
  return db.transaction(fn);
}
