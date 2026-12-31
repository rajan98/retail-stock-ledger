// Closed days and document date limits on a real database (spec 02 §8).
import { addDays, format, parseISO } from "date-fns";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ROLE_PERMISSIONS } from "@/core/auth/permissions";
import { users } from "@/core/auth/schema";
import { todayInStore } from "@/core/dates";
import { getDb, withTransaction, type Db } from "@/core/db";
import { newId } from "@/core/ids";
import { setSetting } from "@/core/settings/service";
import { organizations, stores } from "@/core/tenancy/schema";
import { getTestDbConfig, truncateRsl } from "../../../../tests/integration/test-db";
import { assertDateOpen, assertDocDateAllowed } from "..";
import { dayClosings } from "../schema";

const userId = newId();
const orgId = newId();
const main = { orgId, storeId: newId() };
const second = { orgId, storeId: newId() };
let client: postgres.Sql;
let pool: Db;

beforeAll(async () => {
  await truncateRsl();
  const db = getDb();
  await db.insert(users).values({ id: userId, name: "U", email: "locks@example.com" });
  await db.insert(organizations).values({ id: orgId, name: "Locked", slug: "locked" });
  await db.insert(stores).values([
    { id: main.storeId, orgId, code: "main", name: "Main", docPrefix: "MN" },
    { id: second.storeId, orgId, code: "two", name: "Two", docPrefix: "TWO" },
  ]);
  client = postgres(getTestDbConfig().appUrl, { max: 4, prepare: false, max_pipeline: 1 });
  pool = drizzle(client);
});

afterAll(async () => {
  await client?.end();
});

const post = (ctx: { orgId: string; storeId: string }, date: string, db: Db = getDb()) =>
  withTransaction({ db }, (tx) => assertDateOpen(tx, ctx, date));

const close = (ctx: { orgId: string; storeId: string }, date: string) =>
  getDb()
    .insert(dayClosings)
    .values({ ...ctx, businessDate: date, status: "closed" });

const statusOf = async (date: string) => {
  const rows = await getDb()
    .select({ status: dayClosings.status })
    .from(dayClosings)
    .where(and(eq(dayClosings.storeId, main.storeId), eq(dayClosings.businessDate, date)));
  return rows.map((r) => r.status);
};

const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => (resolve = done));
  return { promise, resolve };
};

const pause = () => new Promise((resolve) => setTimeout(resolve, 300));

describe("assertDateOpen", () => {
  it("lets an open day through, leaving an open day row to lock", async () => {
    await post(main, "2026-05-01");
    await post(main, "2026-05-01");
    expect(await statusOf("2026-05-01")).toEqual(["open"]);
  });

  it("blocks a closed day of that store only", async () => {
    await close(main, "2026-05-02");
    await expect(post(main, "2026-05-02")).rejects.toMatchObject({
      code: "PERIOD_LOCKED",
      message: expect.stringContaining("02/05/2026"),
    });
    await post(second, "2026-05-02");
    await post(main, "2026-05-03");
  });

  it("does not lock when the store's closing is informational only", async () => {
    await close(second, "2026-05-04");
    await setSetting({ db: getDb(), ...second }, "day_closing.lock_on_close", false, userId);
    await post(second, "2026-05-04");
  });

  it("lets posts of one day run together and makes a closing wait for them", async () => {
    await post(main, "2026-05-05");
    const locked = deferred();
    const release = deferred();
    const posting = pool.transaction(async (tx) => {
      await assertDateOpen(tx, main, "2026-05-05");
      locked.resolve();
      await release.promise;
    });
    await locked.promise;
    await post(main, "2026-05-05", pool);

    let closed = false;
    const closing = pool
      .update(dayClosings)
      .set({ status: "closed" })
      .where(and(eq(dayClosings.storeId, main.storeId), eq(dayClosings.businessDate, "2026-05-05")))
      .then(() => {
        closed = true;
      });
    await pause();
    expect(closed).toBe(false);
    release.resolve();
    await posting;
    await closing;
    await expect(post(main, "2026-05-05")).rejects.toMatchObject({ code: "PERIOD_LOCKED" });
  });

  it("makes a post wait for a running closing, then rejects it", async () => {
    const written = deferred();
    const release = deferred();
    const closing = pool.transaction(async (tx) => {
      await tx.insert(dayClosings).values({ ...main, businessDate: "2026-05-06", status: "closed" });
      written.resolve();
      await release.promise;
    });
    await written.promise;
    const posting = post(main, "2026-05-06", pool);
    const outcome = expect(posting).rejects.toMatchObject({ code: "PERIOD_LOCKED" });
    await pause();
    release.resolve();
    await closing;
    await outcome;
  });
});

describe("assertDocDateAllowed", () => {
  const daysFromToday = (days: number) =>
    format(addDays(parseISO(todayInStore({ storeTimezone: "Asia/Kolkata" })), days), "yyyy-MM-dd");
  const owner = () => ({
    db: getDb(),
    ...main,
    storeTimezone: "Asia/Kolkata",
    permissions: ROLE_PERMISSIONS.owner,
  });
  const cashier = () => ({ ...owner(), permissions: ROLE_PERMISSIONS.cashier });

  it("allows up to 1 day in the future", async () => {
    await assertDocDateAllowed(cashier(), daysFromToday(0));
    await assertDocDateAllowed(cashier(), daysFromToday(1));
    await expect(assertDocDateAllowed(owner(), daysFromToday(2))).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("limits back-dating unless the user may back-date", async () => {
    await assertDocDateAllowed(cashier(), daysFromToday(-365));
    await setSetting({ db: getDb(), orgId, storeId: null }, "documents.max_backdate_days", 7, userId);
    await assertDocDateAllowed(cashier(), daysFromToday(-7));
    await expect(assertDocDateAllowed(cashier(), daysFromToday(-8))).rejects.toMatchObject({ code: "VALIDATION" });
    await assertDocDateAllowed(owner(), daysFromToday(-800));
  });

  it("rejects an invalid date", async () => {
    await expect(assertDocDateAllowed(owner(), "2026-02-30")).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(post(main, "31/12/2026")).rejects.toMatchObject({ code: "VALIDATION" });
  });
});
