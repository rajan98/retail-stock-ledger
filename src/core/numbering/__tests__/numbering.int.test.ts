// Gap-free numbering on a real database (spec 02 §7, invariant 6).
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { users } from "@/core/auth/schema";
import { getDb, withTransaction, type Db } from "@/core/db";
import type { DocType } from "@/core/documents/types";
import { newId } from "@/core/ids";
import { setSetting } from "@/core/settings/service";
import { organizations, stores } from "@/core/tenancy/schema";
import { getTestDbConfig, truncateRsl } from "../../../../tests/integration/test-db";
import { nextDocumentNumber } from "..";

const userId = newId();
const orgId = newId();
const main = { orgId, storeId: newId() };
const second = { orgId, storeId: newId() };
let client: postgres.Sql;
let pool: Db;

beforeAll(async () => {
  await truncateRsl();
  const db = getDb();
  await db.insert(users).values({ id: userId, name: "U", email: "numbering@example.com" });
  await db.insert(organizations).values({ id: orgId, name: "Numbering", slug: "numbering" });
  await db.insert(stores).values([
    { id: main.storeId, orgId, code: "main", name: "Main", docPrefix: "MN" },
    { id: second.storeId, orgId, code: "two", name: "Two", docPrefix: "TWO" },
  ]);
  // More connections than the app pool, so 20 transactions really run at once.
  client = postgres(getTestDbConfig().appUrl, { max: 20, prepare: false, max_pipeline: 1 });
  pool = drizzle(client);
});

afterAll(async () => {
  await client?.end();
});

const next = (ctx: { orgId: string; storeId: string }, docType: DocType, date: string, db: Db = getDb()) =>
  withTransaction({ db }, (tx) => nextDocumentNumber(tx, ctx, docType, date));

const numbers = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, i) => `${prefix}${String(i + 1).padStart(5, "0")}`);

const setInvoiceFormat = (format: string) =>
  setSetting({ db: getDb(), ...main }, "sales.invoice_number_format", format, userId);

describe("nextDocumentNumber", () => {
  it("gives 20 parallel transactions unique numbers without gaps", async () => {
    const result = await Promise.all(
      Array.from({ length: 20 }, () =>
        pool.transaction(async (tx) => {
          const number = await nextDocumentNumber(tx, main, "purchase_bill", "2026-12-31");
          await new Promise((resolve) => setTimeout(resolve, 5));
          return number;
        }),
      ),
    );
    expect(result.sort()).toEqual(numbers("MN/PB/26-27/", 20));
  });

  it("counts each fiscal year, kind and store on its own", async () => {
    const result = await Promise.all(
      Array.from({ length: 20 }, (_, i) => next(main, "expense", i % 2 ? "2027-03-31" : "2027-04-01", pool)),
    );
    expect(result.filter((n) => n.includes("26-27")).sort()).toEqual(numbers("MN/EXP/26-27/", 10));
    expect(result.filter((n) => n.includes("27-28")).sort()).toEqual(numbers("MN/EXP/27-28/", 10));

    expect(await next(main, "purchase_bill", "2027-04-01")).toBe("MN/PB/27-28/00001");
    expect(await next(main, "purchase_bill", "2027-03-31")).toBe("MN/PB/26-27/00021");
    expect(await next(second, "purchase_bill", "2026-12-31")).toBe("TWO/PB/26-27/00001");
    expect(await next(main, "daily_summary", "2026-12-31")).toBe("MN/DS/26-27/00001");
  });

  it("returns the number of a rolled-back transaction", async () => {
    await expect(
      pool.transaction(async (tx) => {
        await nextDocumentNumber(tx, main, "stock_adjustment", "2026-12-31");
        throw new Error("posting failed");
      }),
    ).rejects.toThrow("posting failed");
    expect(await next(main, "stock_adjustment", "2026-12-31")).toBe("MN/ADJ/26-27/00001");
  });

  it("formats sales from the store's invoice format and enforces the GST length", async () => {
    expect(await next(main, "sale", "2026-12-31")).toBe("MN2627-00001");
    await setInvoiceFormat("{prefix}/INVOICE/{fy}/{seq5}");
    // Unregistered stores issue no GST document.
    expect(await next(main, "sale", "2026-12-31")).toBe("MN/INVOICE/26-27/00002");
    await getDb()
      .update(stores)
      .set({ gstRegistrationType: "regular", gstin: "36ABCDE1234F1Z5", stateCode: "36" })
      .where(eq(stores.id, main.storeId));
    await expect(next(main, "sale", "2026-12-31")).rejects.toMatchObject({ code: "VALIDATION" });
    await setInvoiceFormat("{prefix}{fy2}-{seq5}");
    // The failed attempt used no number.
    expect(await next(main, "sale", "2026-12-31")).toBe("MN2627-00003");
  });

  it("does not number for an unknown store or a store of another organization", async () => {
    for (const ctx of [
      { orgId, storeId: newId() },
      { orgId: newId(), storeId: main.storeId },
    ]) {
      await expect(next(ctx, "sale", "2026-12-31")).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
  });
});
