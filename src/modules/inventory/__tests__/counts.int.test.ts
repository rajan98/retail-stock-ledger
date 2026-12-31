// Physical counts end to end against a real database (spec modules/inventory §2.6).
import { and, asc, eq, isNull } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { AuthSession } from "@/core/auth/provider";
import type { RequestContext } from "@/core/context";
import { buildRequestContext } from "@/core/context/tenant";
import { getDb, withTransaction } from "@/core/db";
import { todayInStore } from "@/core/dates";
import { dayClosings, stockCountLines, stockCounts, stockMovements } from "@/core/db/schema";
import { newId } from "@/core/ids";
import { setSetting } from "@/core/settings";
import { assertLedgerInvariants } from "../../../../tests/helpers/ledger-invariants";
import { truncateRsl } from "../../../../tests/integration/test-db";
import { units, items } from "../../catalog/schema";
import { createItem, setItemActive } from "../../catalog/service/items";
import { createCategory } from "../../catalog/service/masters";
import { categorySchema, itemCreateSchema } from "../../catalog/validators";
import { createMember, createStore } from "../../tenancy/service";
import { createSuperAdmin, memberInput, setupOrg, storeInput, userContext } from "../../tenancy/__tests__/fixtures";
import { cancelCountAction, createCountAction, postCountAction, saveCountEntriesAction } from "../count-actions";
import { recordStockMovements } from "../ledger";
import { getStockOnHand, reconcileBalances } from "../queries/balances";
import { getCount, listCounts } from "../queries/counts";
import { listDocumentMovements } from "../queries/movements";
import { getItemStockCard } from "../queries/stock";
import { createAdjustment, postAdjustment } from "../service/adjustments";
import { cancelCount, createCount, deleteCount, postCount, saveCountEntries, surplusUnitCost } from "../service/counts";
import { adjustmentSchema, countCreateSchema } from "../validators";

const current = vi.hoisted(() => ({ userId: null as string | null }));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
// Internal views are faked here without a PIN unlock; the recheck itself is tested in tenancy's ledger-access tests.
vi.mock("@/core/auth/ledger-access", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/core/auth/ledger-access")>()),
  requireLedgerAccess: vi.fn(),
}));
vi.mock("@/core/auth/provider", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/core/auth/provider")>();
  const getSession = async (): Promise<AuthSession | null> =>
    current.userId
      ? {
          sessionId: "01900000-0000-7000-8000-000000000000",
          userId: current.userId,
          email: "test@example.com",
          name: "Test",
          platformRole: null,
          expiresAt: new Date(Date.now() + 60_000),
        }
      : null;
  return { ...original, getAuth: () => ({ ...original.getAuth(), getSession }) };
});

type Org = Awaited<ReturnType<typeof setupOrg>>;

let a: Org;
let owner: RequestContext;
let cashier: RequestContext;
let otherStore: RequestContext;
let otherOrg: RequestContext;
let pcs: string;
let today: string;

async function storeContext(orgSlug: string, userId: string, code = "main") {
  const context = await buildRequestContext(userContext(userId), orgSlug, code);
  if (!context) throw new Error("no access");
  return context;
}

async function newItem(extra: Record<string, unknown> = {}, ctx = owner) {
  const input = itemCreateSchema.parse({ name: `Item ${newId()}`, baseUnitId: pcs, trackStock: true, ...extra });
  return (await createItem(ctx, input)).itemId;
}

const move = (
  movementType: "purchase" | "sale",
  itemId: string,
  qty: string,
  unitCost?: string,
  extra: { entryVisibility?: "internal"; ctx?: RequestContext } = {},
) => {
  const ctx = extra.ctx ?? owner;
  return withTransaction(ctx, (tx) =>
    recordStockMovements(tx, ctx, [{ itemId, movementType, qty, unitCost }], {
      docType: movementType === "sale" ? "sale" : "purchase_bill",
      docId: newId(),
      businessDate: today,
      entryVisibility: extra.entryVisibility ?? "authorized",
      confirmNegative: true,
    }),
  );
};
const buy = (itemId: string, qty: string, unitCost: string) => move("purchase", itemId, qty, unitCost);
const sell = (itemId: string, qty: string) => move("sale", itemId, qty);

const onHand = async (itemId: string) => (await getStockOnHand(owner, [itemId])).get(itemId)?.qtyOnHand ?? "0";

const createInput = (values: Record<string, unknown>) => countCreateSchema.parse({ countDate: today, ...values });
const custom = (itemIds: string[], extra: Record<string, unknown> = {}) =>
  createInput({ scope: "custom", itemIds, ...extra });

const detail = async (id: string, ctx = owner) => (await getCount(ctx, id))!;
const lineOf = async (id: string, itemId: string, ctx = owner) =>
  (await detail(id, ctx)).lines.find((line) => line.itemId === itemId)!;

/** Saves `{ itemId: qty }` for a count; null clears. */
async function enter(countId: string, values: Record<string, string | null>, ctx = owner) {
  const lines = (await detail(countId, ctx)).lines;
  const entries = Object.entries(values).map(([itemId, countedQty]) => ({
    lineId: lines.find((line) => line.itemId === itemId)!.lineId,
    countedQty,
  }));
  return saveCountEntries(ctx, { countId, entries });
}

const ref = async (id: string) => ({ id, version: (await detail(id)).version });

const setPolicy = (value: "block" | "warn" | undefined) =>
  setSetting(
    { db: getDb(), orgId: owner.orgId, storeId: owner.storeId },
    "inventory.negative_stock_policy",
    value,
    owner.userId,
  );

beforeAll(async () => {
  await truncateRsl();
  const admin = await createSuperAdmin();
  a = await setupOrg(admin, "Alpha Paints", "owner-a@example.com", { stores: 2 });
  const b = await setupOrg(admin, "Beta Hardware", "owner-b@example.com");
  await createStore(a.ctx, storeInput("two"));
  const member = await createMember(a.ctx, memberInput("cashier@example.com", "cashier", [a.storeId]));
  owner = await storeContext(a.orgSlug, a.owner.userId);
  cashier = await storeContext(a.orgSlug, member.userId);
  otherStore = await storeContext(a.orgSlug, a.owner.userId, "two");
  otherOrg = await storeContext(b.orgSlug, b.owner.userId);
  today = todayInStore(owner);
  const [unit] = await getDb()
    .select()
    .from(units)
    .where(and(isNull(units.orgId), eq(units.code, "PCS")));
  pcs = unit!.id;
});

describe("count lifecycle", () => {
  it("posts differences against the expected quantity, then cancels", async () => {
    const [x, y, z, w] = [await newItem(), await newItem(), await newItem(), await newItem()];
    await buy(x, "10", "100");
    await buy(y, "5", "20");
    await buy(w, "4", "1");
    const { id } = await createCount(owner, custom([x, y, z, w]));
    const before = await detail(id);
    expect(before.status).toBe("draft");
    expect(before.lines.map((l) => [l.itemId, l.systemQty]).sort()).toEqual(
      [
        [x, "10.000"],
        [y, "5.000"],
        [z, "0.000"],
        [w, "4.000"],
      ].sort(),
    );

    // Sold after the snapshot, before entry: not a difference.
    await sell(x, "2");
    await enter(id, { [x]: "7", [y]: "5", [z]: "3" });
    expect(await lineOf(id, x)).toMatchObject({
      systemQty: "10.000",
      expectedQty: "8.000",
      countedQty: "7.000",
      differenceQty: "-1.000",
      unitCost: "100.000000",
      value: "-100.00",
    });
    // Never costed: the surplus goes in at zero.
    expect(await lineOf(id, z)).toMatchObject({ differenceQty: "3.000", value: "0.00" });
    // Sold after the entry: the difference stays.
    await sell(x, "1");

    expect(await detail(id)).toMatchObject({ countedCount: 3, differenceCount: 2, valueImpact: "-100.00" });
    const posted = await postCount(owner, await ref(id));
    expect(posted.docNumber).toMatch(/^MN\/SC\/\d\d-\d\d\/00001$/);
    expect(await onHand(x)).toBe("6.000");
    expect(await onHand(y)).toBe("5.000");
    expect(await onHand(z)).toBe("3.000");
    expect(await onHand(w)).toBe("4.000");
    const movements = await listDocumentMovements(owner, "stock_count", id);
    expect(movements.map((m) => [m.itemId, m.movementType, m.qtyIn, m.qtyOut, m.unitCost]).sort()).toEqual(
      [
        [x, "count_out", "0.000", "1.000", "100.000000"],
        [z, "count_in", "3.000", "0.000", "0.000000"],
      ].sort(),
    );
    expect(await detail(id)).toMatchObject({
      status: "posted",
      docNumber: posted.docNumber,
      valueImpact: "-100.00",
    });
    expect((await listCounts(owner)).rows[0]).toMatchObject({ id, lineCount: 4, countedCount: 3 });
    await assertLedgerInvariants(owner.storeId!);

    await expect(postCount(owner, await ref(id))).rejects.toMatchObject({ code: "INVALID_STATE" });
    await expect(enter(id, { [x]: "1" })).rejects.toMatchObject({ code: "INVALID_STATE" });
    await expect(deleteCount(owner, await ref(id))).rejects.toMatchObject({ code: "INVALID_STATE" });

    await cancelCount(owner, { ...(await ref(id)), reason: "Counted the wrong shelf" });
    expect(await onHand(x)).toBe("7.000");
    expect(await onHand(z)).toBe("0.000");
    expect(await detail(id)).toMatchObject({ status: "cancelled", cancelReason: "Counted the wrong shelf" });
    await assertLedgerInvariants(owner.storeId!);
  });

  it("re-records the expected quantity when an entry is saved again or cleared", async () => {
    const x = await newItem();
    await buy(x, "10", "1");
    const { id } = await createCount(owner, custom([x]));
    await enter(id, { [x]: "10" });
    await sell(x, "3");
    await enter(id, { [x]: "6" });
    expect(await lineOf(id, x)).toMatchObject({ expectedQty: "7.000", differenceQty: "-1.000" });
    await enter(id, { [x]: null });
    expect(await lineOf(id, x)).toMatchObject({ countedQty: null, expectedQty: null, differenceQty: null });
    await expect(postCount(owner, await ref(id))).rejects.toMatchObject({ code: "VALIDATION" });
    await deleteCount(owner, await ref(id));
    expect(await getCount(owner, id)).toBeNull();
    expect(await getDb().select().from(stockCountLines).where(eq(stockCountLines.countId, id))).toEqual([]);
  });

  it("refuses to post a count changed since it was opened", async () => {
    const x = await newItem();
    await buy(x, "2", "1");
    const { id } = await createCount(owner, custom([x]));
    const stale = await ref(id);
    await enter(id, { [x]: "1" });
    await expect(postCount(owner, stale)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(await onHand(x)).toBe("2.000");
  });

  it("cannot be posted or cancelled on a closed day", async () => {
    const x = await newItem();
    await buy(x, "5", "10");
    const date = "2026-05-04";
    const { id } = await createCount(owner, custom([x], { countDate: date }));
    await enter(id, { [x]: "4" });
    const close = (status: "closed" | "open") =>
      getDb()
        .insert(dayClosings)
        .values({ orgId: owner.orgId, storeId: owner.storeId!, businessDate: date, status })
        .onConflictDoUpdate({ target: [dayClosings.storeId, dayClosings.businessDate], set: { status } });
    await close("closed");
    await expect(postCount(owner, await ref(id))).rejects.toMatchObject({ code: "PERIOD_LOCKED" });
    expect(await onHand(x)).toBe("5.000");
    await close("open");
    await postCount(owner, await ref(id));
    await close("closed");
    await expect(cancelCount(owner, { ...(await ref(id)), reason: "no" })).rejects.toMatchObject({
      code: "PERIOD_LOCKED",
    });
    expect(await onHand(x)).toBe("4.000");
  });

  it("applies the negative stock policy to shortages", async () => {
    const x = await newItem();
    await buy(x, "3", "10");
    const { id } = await createCount(owner, custom([x]));
    await enter(id, { [x]: "0" });
    await sell(x, "2");
    await setPolicy("block");
    await expect(postCount(owner, { ...(await ref(id)), confirmNegative: true })).rejects.toMatchObject({
      code: "INSUFFICIENT_STOCK",
    });
    await setPolicy(undefined);
    await expect(postCount(owner, await ref(id))).rejects.toMatchObject({ details: { canConfirm: true } });
    expect((await detail(id)).status).toBe("draft");
    await postCount(owner, { ...(await ref(id)), confirmNegative: true });
    expect(await onHand(x)).toBe("-2.000");
    await assertLedgerInvariants(owner.storeId!);
  });

  it("does not apply a shortage twice when two counts overlap", async () => {
    const x = await newItem();
    await buy(x, "10", "10");
    const first = await createCount(owner, custom([x]));
    const second = await createCount(owner, custom([x]));
    await enter(first.id, { [x]: "8" });
    await enter(second.id, { [x]: "8" });
    await postCount(owner, await ref(first.id));
    await expect(postCount(owner, await ref(second.id))).rejects.toMatchObject({ code: "CONFLICT" });
    // Counted again after the correction, the second count has nothing to change.
    await enter(second.id, { [x]: null });
    await enter(second.id, { [x]: "8" });
    await postCount(owner, await ref(second.id));
    expect(await onHand(x)).toBe("8.000");
  });

  it("refuses differences of items that stopped tracking stock", async () => {
    const x = await newItem();
    await buy(x, "2", "10");
    const { id } = await createCount(owner, custom([x]));
    await enter(id, { [x]: "1" });
    await getDb().update(items).set({ trackStock: false }).where(eq(items.id, x));
    await expect(postCount(owner, await ref(id))).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("keeps the stock card right through opening stock, an adjustment and a count", async () => {
    const x = await newItem();
    for (const [reason, direction, qty, unitCost] of [
      ["opening", "in", "10", "20"],
      ["damage", "out", "2", ""],
    ] as const) {
      const lines = [{ itemId: x, direction, qty, unitId: pcs, unitCost }];
      const draft = await createAdjustment(owner, adjustmentSchema.parse({ adjustmentDate: today, reason, lines }));
      await postAdjustment(owner, draft);
    }
    const { id } = await createCount(owner, custom([x]));
    await enter(id, { [x]: "7" });
    await postCount(owner, await ref(id));

    const card = (await getItemStockCard(owner, x))!;
    expect(card.stock).toMatchObject({ qtyOnHand: "7.000", avgCost: "20.000000", stockValue: "140.00" });
    expect([...card.movements.rows].reverse().map((m) => [m.balanceQtyAfter, m.value])).toEqual([
      ["10.000", "200.00"],
      ["8.000", "40.00"],
      ["7.000", "20.00"],
    ]);
    expect(await reconcileBalances(owner, owner.storeId!)).toEqual([]);
  });

  it("asks before a cancellation takes stock below zero", async () => {
    const x = await newItem();
    await buy(x, "1", "10");
    const { id } = await createCount(owner, custom([x]));
    await enter(id, { [x]: "3" });
    await postCount(owner, await ref(id));
    await sell(x, "3");
    await expect(cancelCount(owner, { ...(await ref(id)), reason: "Wrong" })).rejects.toMatchObject({
      details: { canConfirm: true },
    });
    await cancelCount(owner, { ...(await ref(id)), reason: "Wrong", confirmNegative: true });
    expect(await onHand(x)).toBe("-2.000");
    await assertLedgerInvariants(owner.storeId!);
  });

  it("uses the last purchase rate for a surplus without an average", () => {
    expect(surplusUnitCost({ avgCost: "12.000000", lastPurchaseRate: "9" })).toBe("12.000000");
    expect(surplusUnitCost({ avgCost: "0.000000", lastPurchaseRate: "9.500000" })).toBe("9.500000");
    expect(surplusUnitCost(undefined)).toBe("0");
  });
});

describe("count scope", () => {
  it("takes a category with its subcategories, active tracked items only", async () => {
    const parent = await createCategory(owner, categorySchema.parse({ name: "Paint" }));
    const child = await createCategory(owner, categorySchema.parse({ name: "Primer", parentId: parent.id }));
    const inParent = await newItem({ categoryId: parent.id });
    const inChild = await newItem({ categoryId: child.id });
    await newItem({ categoryId: child.id, trackStock: false });
    const inactive = await newItem({ categoryId: child.id });
    await setItemActive(owner, { id: inactive, isActive: false });

    const { id } = await createCount(owner, createInput({ scope: "category", scopeRef: parent.id }));
    const count = await detail(id);
    expect(count.scopeLabel).toBe("Category: Paint");
    expect(count.lines.map((l) => l.itemId).sort()).toEqual([inParent, inChild].sort());

    const service = await newItem({ trackStock: false });
    await expect(createCount(owner, custom([inParent, service]))).rejects.toMatchObject({ code: "VALIDATION" });
    const empty = await createCategory(owner, categorySchema.parse({ name: "Empty" }));
    await expect(createCount(owner, createInput({ scope: "category", scopeRef: empty.id }))).rejects.toMatchObject({
      code: "VALIDATION",
    });
  });
});

describe("permissions, isolation and visibility", () => {
  it("lets a cashier enter quantities but not create, post or see costs", async () => {
    const x = await newItem();
    await buy(x, "4", "50");
    const { id } = await createCount(owner, custom([x]));
    const tenant = { orgSlug: a.orgSlug, storeCode: "main" };
    current.userId = cashier.userId;
    expect(await createCountAction(tenant, { countDate: today, scope: "all" })).toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
    const line = await lineOf(id, x, cashier);
    expect(
      await saveCountEntriesAction(tenant, { countId: id, entries: [{ lineId: line.lineId, countedQty: "3" }] }),
    ).toEqual({ ok: true, data: { saved: 1 } });
    expect(await lineOf(id, x, cashier)).toMatchObject({ differenceQty: "-1.000", unitCost: null, value: null });
    expect((await detail(id, cashier)).valueImpact).toBeNull();
    const version = (await detail(id)).version;
    expect(await postCountAction(tenant, { id, version })).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    expect(await cancelCountAction(tenant, { id, version, reason: "x" })).toMatchObject({
      error: { code: "FORBIDDEN" },
    });
    await expect(createCount(cashier, custom([x]))).rejects.toMatchObject({ code: "FORBIDDEN" });

    current.userId = owner.userId;
    expect(await postCountAction(tenant, { id, version })).toMatchObject({ ok: true });
    current.userId = null;
    expect(await onHand(x)).toBe("3.000");
  });

  it("hides counts from other stores and organizations", async () => {
    const x = await newItem();
    await buy(x, "1", "1");
    const { id } = await createCount(owner, custom([x]));
    const line = await lineOf(id, x);
    for (const stranger of [otherStore, otherOrg]) {
      expect(await getCount(stranger, id)).toBeNull();
      expect((await listCounts(stranger)).total).toBe(0);
      await expect(
        saveCountEntries(stranger, { countId: id, entries: [{ lineId: line.lineId, countedQty: "9" }] }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(postCount(stranger, { id, version: 1 })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(deleteCount(stranger, { id, version: 1 })).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
    const theirs = await newItem({}, otherOrg);
    await expect(createCount(owner, custom([theirs]))).rejects.toMatchObject({ code: "VALIDATION" });
    // Another store counts its own stock.
    const { id: second } = await createCount(otherStore, custom([x]));
    expect((await detail(second, otherStore)).lines[0]!.systemQty).toBe("0.000");
    // A line of another count is not found.
    await expect(
      saveCountEntries(otherStore, { countId: second, entries: [{ lineId: line.lineId, countedQty: "1" }] }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("suppresses costs of items with hidden movements and keeps internal counts apart", async () => {
    const x = await newItem();
    const y = await newItem();
    await buy(x, "5", "10");
    await buy(y, "5", "10");
    await move("purchase", x, "5", "30", { entryVisibility: "internal" });
    const { id } = await createCount(owner, custom([x, y]));
    await enter(id, { [x]: "9", [y]: "4" });
    // Physical stock: both classes.
    expect(await lineOf(id, x)).toMatchObject({ expectedQty: "10.000", unitCost: null, value: null });
    expect(await lineOf(id, y)).toMatchObject({ value: "-10.00" });
    expect((await detail(id)).valueImpact).toBeNull();
    const consolidated = { ...owner, entryView: "consolidated" as const };
    expect(await lineOf(id, x, consolidated)).toMatchObject({ unitCost: "20.000000", value: "-20.00" });
    await expect(postCount(consolidated, await ref(id))).rejects.toMatchObject({ code: "FORBIDDEN" });

    const internal = { ...owner, entryView: "internal" as const };
    const { id: hidden } = await createCount(internal, custom([y]));
    expect(await getCount(owner, hidden)).toBeNull();
    expect((await listCounts(owner)).rows.map((r) => r.id)).not.toContain(hidden);
    const [doc] = await getDb().select().from(stockCounts).where(eq(stockCounts.id, hidden));
    expect(doc!.entryVisibility).toBe("internal");
    await enter(hidden, { [y]: "4" }, internal);
    await postCount(internal, { id: hidden, version: (await detail(hidden, internal)).version });
    const written = await getDb()
      .select()
      .from(stockMovements)
      .where(eq(stockMovements.docId, hidden))
      .orderBy(asc(stockMovements.seq));
    expect(written.map((m) => m.entryVisibility)).toEqual(["internal"]);
    await assertLedgerInvariants(owner.storeId!);
  });
});
