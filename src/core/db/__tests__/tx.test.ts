import { PgTransaction } from "drizzle-orm/pg-core";
import { describe, expect, it, vi } from "vitest";
import type { Db } from "../client";
import { withTransaction, type Tx } from "../tx";

describe("withTransaction", () => {
  it("opens a transaction on a plain db", async () => {
    const tx = {} as Tx;
    const transaction = vi.fn((fn: (t: Tx) => Promise<string>) => fn(tx));
    const db = { transaction } as unknown as Db;

    await expect(withTransaction({ db }, async (t) => (t === tx ? "new" : "other"))).resolves.toBe("new");
    expect(transaction).toHaveBeenCalledOnce();
  });

  it("passes an existing transaction through", async () => {
    const tx = Object.create(PgTransaction.prototype) as Tx;
    const nested = vi.spyOn(tx, "transaction");

    await expect(withTransaction({ db: tx }, async (t) => (t === tx ? "same" : "other"))).resolves.toBe("same");
    expect(nested).not.toHaveBeenCalled();
  });
});
