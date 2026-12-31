// The stock ledger against a real database.
import { and, asc, eq, isNull } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { auditLogs } from "@/core/audit/schema";
import type { RequestContext } from "@/core/context";
import { buildRequestContext } from "@/core/context/tenant";
import { getDb, withTransaction } from "@/core/db";
import { AppError } from "@/core/errors";
import { newId } from "@/core/ids";
import { setSetting } from "@/core/settings";
import { assertLedgerInvariants } from "../../../../tests/helpers/ledger-invariants";
import { truncateRsl } from "../../../../tests/integration/test-db";
import { items, units } from "../../catalog/schema";
import { createItem } from "../../catalog/service/items";
import { itemCreateSchema } from "../../catalog/validators";
import { createSuperAdmin, setupOrg, userContext } from "../../tenancy/__tests__/fixtures";
import { recordStockMovements, reverseStockForDocument } from "../ledger";
import { getStockOnHand, reconcileBalances } from "../queries/balances";
import { listDocumentMovements, listItemMovements } from "../queries/movements";
import { stockBalances, stockMovements } from "../schema";
import type { MovementInput, RecordStockOptions } from "../types";

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

let ctx: RequestContext;
let other: RequestContext;
let pcs: string;

const today = "2026-06-15";

async function storeContext(orgSlug: string, userId: string) {
  const context = await buildRequestContext(userContext(userId), orgSlug, "main");
  if (!context) throw new Error("no access");
  return context;
}

async function newItem(context: RequestContext = ctx, extra: Record<string, unknown> = {}) {
  const input = itemCreateSchema.parse({ name: `Item ${newId()}`, baseUnitId: pcs, trackStock: true, ...extra });
  return (await createItem(context, input)).itemId;
}

const options = (extra: Partial<RecordStockOptions> = {}): RecordStockOptions => ({
  docType: "stock_adjustment",
  docId: newId(),
  businessDate: today,
  entryVisibility: "authorized",
  ...extra,
});

const record = (movements: MovementInput[], extra: Partial<RecordStockOptions> = {}, context = ctx) =>
  withTransaction(context, (tx) => recordStockMovements(tx, context, movements, options(extra)));

const reverse = (docId: string, extra: { confirmNegative?: boolean; businessDate?: string } = {}) =>
  withTransaction(ctx, (tx) => reverseStockForDocument(tx, ctx, "stock_adjustment", docId, extra));

const buy = (itemId: string, qty: string, unitCost: string): MovementInput => ({
  itemId,
  movementType: "purchase",
  qty,
  unitCost,
});
const sell = (itemId: string, qty: string): MovementInput => ({ itemId, movementType: "sale", qty });

const balanceWhere = (itemId: string) => and(eq(stockBalances.storeId, ctx.storeId!), eq(stockBalances.itemId, itemId));

async function balance(itemId: string) {
  const [row] = await getDb().select().from(stockBalances).where(balanceWhere(itemId));
  return row;
}

async function setPolicy(value: "block" | "warn" | "allow" | undefined) {
  await setSetting(
    { db: getDb(), orgId: ctx.orgId, storeId: ctx.storeId },
    "inventory.negative_stock_policy",
    value,
    ctx.userId,
  );
}

const movementCount = async (itemId: string) =>
  (await getDb().select().from(stockMovements).where(eq(stockMovements.itemId, itemId))).length;

beforeAll(async () => {
  await truncateRsl();
  const admin = await createSuperAdmin();
  const a = await setupOrg(admin, "Alpha Paints", "owner-a@example.com");
  const b = await setupOrg(admin, "Beta Hardware", "owner-b@example.com");
  ctx = await storeContext(a.orgSlug, a.owner.userId);
  other = await storeContext(b.orgSlug, b.owner.userId);
  const [unit] = await getDb()
    .select()
    .from(units)
    .where(and(isNull(units.orgId), eq(units.code, "PCS")));
  pcs = unit!.id;
});

describe("recordStockMovements", () => {
  it("keeps a weighted-average cost and running balances", async () => {
    const item = await newItem();
    await record([{ itemId: item, movementType: "opening", qty: "10", unitCost: "100" }]);
    await record([buy(item, "10", "200")], { docType: "purchase_bill" });
    const [sold] = await record([sell(item, "5")], { docType: "sale" });
    expect(sold).toMatchObject({
      qtyOut: "5.000",
      unitCost: "150.000000",
      value: "750.00",
      balanceQtyAfter: "15.000",
      avgCostAfter: "150.000000",
      createdBy: ctx.userId,
    });
    await record([buy(item, "5", "110.5")], { docType: "purchase_bill" });
    expect(await balance(item)).toMatchObject({
      qtyOnHand: "20.000",
      avgCost: "140.125000",
      stockValue: "2802.50",
      lastPurchaseRate: "110.500000",
      lastPurchaseDate: today,
      lastSaleDate: today,
    });
    // A back-dated purchase does not replace the last purchase.
    await record([buy(item, "1", "1")], { docType: "purchase_bill", businessDate: "2026-01-01" });
    expect((await balance(item))!.lastPurchaseRate).toBe("110.500000");
    expect((await getStockOnHand(ctx, [item])).get(item)).toMatchObject({ qtyOnHand: "21.000" });
    await assertLedgerInvariants(ctx.storeId!);
  });

  it("applies the movements of one item in order, and defaults inward cost to the average", async () => {
    const item = await newItem();
    const written = await record([
      { itemId: item, movementType: "opening", qty: "3", unitCost: "10" },
      { itemId: item, movementType: "adjustment_out", qty: "1" },
      { itemId: item, movementType: "adjustment_in", qty: "2" },
    ]);
    expect(written.map((m) => m.balanceQtyAfter)).toEqual(["3.000", "2.000", "4.000"]);
    expect(written.map((m) => m.unitCost)).toEqual(["10.000000", "10.000000", "10.000000"]);
    await assertLedgerInvariants(ctx.storeId!);
  });

  it("rejects an inward movement without a cost when there is no average, writing nothing", async () => {
    const item = await newItem();
    const priced = await newItem();
    await expect(
      record([buy(priced, "1", "5"), { itemId: item, movementType: "adjustment_in", qty: "1" }]),
    ).rejects.toMatchObject({ code: "VALIDATION" });
    expect(await movementCount(priced)).toBe(0);
    // A real cost of zero is an average too.
    await record([buy(item, "1", "0")]);
    await record([{ itemId: item, movementType: "adjustment_in", qty: "1" }]);
    expect((await balance(item))!.qtyOnHand).toBe("2.000");
  });

  it("takes only whole quantities for units without decimals", async () => {
    const item = await newItem();
    await expect(record([buy(item, "1.5", "10")])).rejects.toMatchObject({ code: "VALIDATION" });
    expect(await movementCount(item)).toBe(0);
  });

  it("skips items whose stock is not tracked and locks the base unit of the others", async () => {
    const service = await newItem(ctx, { trackStock: false });
    const item = await newItem();
    const locked = async (itemId: string) =>
      (await getDb().select({ locked: items.baseUnitLocked }).from(items).where(eq(items.id, itemId)))[0]!.locked;
    expect(await locked(item)).toBe(false);
    const written = await record([buy(service, "1", "10"), buy(item, "1", "10")]);
    expect(written.map((m) => m.itemId)).toEqual([item]);
    expect(await balance(service)).toBeUndefined();
    expect(await locked(item)).toBe(true);
    expect(await locked(service)).toBe(false);
  });

  it("copies the entry visibility to the movements and their reversal", async () => {
    const item = await newItem();
    const docId = newId();
    const written = await record([buy(item, "2", "10")], { docId, entryVisibility: "internal" });
    expect(written[0]!.entryVisibility).toBe("internal");
    const reversed = await reverse(docId);
    expect(reversed[0]!.entryVisibility).toBe("internal");
  });
});

describe("negative stock policy", () => {
  it("block rejects, even when confirmed, and reports the items", async () => {
    await setPolicy("block");
    const item = await newItem();
    await record([buy(item, "2", "10")]);
    // Repeated lines of one item are added up.
    const error = await record([sell(item, "2"), sell(item, "1")], { confirmNegative: true }).catch((e) => e);
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({
      code: "INSUFFICIENT_STOCK",
      details: { canConfirm: false, items: [{ itemId: item, available: "2", requested: "3" }] },
    });
    expect(await movementCount(item)).toBe(1);
    await record([sell(item, "2")]);
    expect((await balance(item))!.qtyOnHand).toBe("0.000");
  });

  it("warn (the default) asks for confirmation", async () => {
    await setPolicy(undefined);
    const item = await newItem();
    await expect(record([sell(item, "1")])).rejects.toMatchObject({
      code: "INSUFFICIENT_STOCK",
      details: { canConfirm: true },
    });
    expect(await balance(item)).toBeUndefined();
    await record([sell(item, "1")], { confirmNegative: true });
    expect(await balance(item)).toMatchObject({ qtyOnHand: "-1.000", avgCost: "0.000000" });
    // The next inward resets the average to its cost.
    await record([buy(item, "3", "25")]);
    expect(await balance(item)).toMatchObject({ qtyOnHand: "2.000", avgCost: "25.000000", stockValue: "50.00" });
    await assertLedgerInvariants(ctx.storeId!);
  });

  it("allow posts silently", async () => {
    await setPolicy("allow");
    const item = await newItem();
    await record([sell(item, "4")]);
    expect((await balance(item))!.qtyOnHand).toBe("-4.000");
    await setPolicy(undefined);
  });

  it("checks the negative stock policy against the document's final quantity", async () => {
    await setPolicy("block");
    const item = await newItem();
    await record([
      { itemId: item, movementType: "adjustment_out", qty: "5" },
      { itemId: item, movementType: "purchase", qty: "10", unitCost: "4" },
    ]);
    expect(await balance(item)).toMatchObject({ qtyOnHand: "5.000", avgCost: "4.000000" });
    await setPolicy(undefined);
  });

  it("lets exactly one of two parallel postings take the last unit", async () => {
    await setPolicy("block");
    const item = await newItem();
    await record([buy(item, "1", "10")]);
    const results = await Promise.allSettled([record([sell(item, "1")]), record([sell(item, "1")])]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({ reason: { code: "INSUFFICIENT_STOCK" } });
    expect((await balance(item))!.qtyOnHand).toBe("0.000");
    await setPolicy(undefined);
  });

  it("serializes parallel first movements of items listed in opposite order", async () => {
    const [x, y] = [await newItem(), await newItem()];
    await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        record(i % 2 ? [buy(x, "1", "10"), buy(y, "1", "10")] : [buy(y, "1", "10"), buy(x, "1", "10")]),
      ),
    );
    expect((await balance(x))!.qtyOnHand).toBe("8.000");
    expect((await balance(y))!.qtyOnHand).toBe("8.000");
    await assertLedgerInvariants(ctx.storeId!);
  });
});

describe("reverseStockForDocument", () => {
  it("mirrors the document at original costs, once", async () => {
    const item = await newItem();
    await record([buy(item, "10", "100")], { docType: "purchase_bill", businessDate: "2026-06-01" });
    const docId = newId();
    await record([buy(item, "10", "200"), { itemId: item, movementType: "adjustment_out", qty: "4" }], { docId });
    const reversed = await reverse(docId);
    expect(reversed.map((m) => [m.qtyIn, m.qtyOut, m.unitCost])).toEqual([
      ["4.000", "0.000", "150.000000"],
      ["0.000", "10.000", "200.000000"],
    ]);
    expect(reversed.every((m) => m.reversesMovementId && m.businessDate === today)).toBe(true);
    expect(await balance(item)).toMatchObject({
      qtyOnHand: "10.000",
      avgCost: "100.000000",
      stockValue: "1000.00",
      lastPurchaseRate: "100.000000",
      lastPurchaseDate: "2026-06-01",
    });
    expect(await reverse(docId)).toEqual([]);
    await assertLedgerInvariants(ctx.storeId!);
  });

  it("applies the negative stock policy", async () => {
    await setPolicy("block");
    const item = await newItem();
    const docId = newId();
    await record([buy(item, "5", "10")], { docId });
    await record([sell(item, "3")], { docType: "sale" });
    await expect(reverse(docId, { confirmNegative: true })).rejects.toMatchObject({ code: "INSUFFICIENT_STOCK" });
    await setPolicy(undefined);
    await expect(reverse(docId)).rejects.toMatchObject({ details: { canConfirm: true } });
    await reverse(docId, { confirmNegative: true, businessDate: "2026-06-20" });
    expect((await balance(item))!.qtyOnHand).toBe("-3.000");
    await assertLedgerInvariants(ctx.storeId!);
  });
});

describe("movement queries", () => {
  it("lists item and document movements, limited to the entry view", async () => {
    const item = await newItem();
    const docId = newId();
    await record([buy(item, "5", "10")], { docId });
    await record([sell(item, "1")], { docType: "sale" });

    const page = await listItemMovements(ctx, item, { pageSize: 1 });
    expect(page.total).toBe(2);
    expect(page.rows).toMatchObject([
      { movementType: "sale", baseUnitCode: "PCS", balanceQtyAfter: "4.000", avgCostAfter: "10.000000" },
    ]);
    expect(await listDocumentMovements(ctx, "stock_adjustment", docId)).toHaveLength(1);

    await record([buy(item, "5", "30")], { entryVisibility: "internal" });
    const partial = await listItemMovements(ctx, item);
    expect(partial.total).toBe(2);
    // Running balances and costs would reveal the hidden entry.
    expect(partial.rows.every((r) => r.balanceQtyAfter === null && r.unitCost === null)).toBe(true);
    const all = await listItemMovements({ ...ctx, entryView: "consolidated" }, item);
    expect(all.total).toBe(3);
    expect(all.rows[0]).toMatchObject({ balanceQtyAfter: "9.000", unitCost: "30.000000" });
    // Physical stock includes both.
    expect((await getStockOnHand(ctx, [item])).get(item)!.qtyOnHand).toBe("9.000");
  });
});

describe("tenant isolation", () => {
  it("rejects another organization's item and store", async () => {
    const mine = await newItem();
    const theirs = await newItem(other);
    await expect(record([buy(theirs, "1", "1")])).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(record([buy(mine, "1", "1")], {}, { ...ctx, storeId: other.storeId })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(await movementCount(mine)).toBe(0);
    expect(await movementCount(theirs)).toBe(0);
  });

  it("hides stock, movements and reversal from the other organization", async () => {
    const item = await newItem();
    const docId = newId();
    await record([buy(item, "1", "1")], { docId });
    expect((await getStockOnHand(other, [item])).size).toBe(0);
    expect((await listItemMovements(other, item)).total).toBe(0);
    expect(await listDocumentMovements(other, "stock_adjustment", docId)).toEqual([]);
    expect(await withTransaction(other, (tx) => reverseStockForDocument(tx, other, "stock_adjustment", docId))).toEqual(
      [],
    );
    await expect(reconcileBalances(other, ctx.storeId!)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("reconcileBalances", () => {
  it("finds a tampered or missing balance and fixes it only with apply", async () => {
    expect(await reconcileBalances(ctx, ctx.storeId!)).toEqual([]);
    const [first, second] = await getDb()
      .select()
      .from(stockBalances)
      .where(eq(stockBalances.storeId, ctx.storeId!))
      .orderBy(asc(stockBalances.itemId))
      .limit(2);
    await getDb().update(stockBalances).set({ qtyOnHand: "999" }).where(balanceWhere(first!.itemId));
    await getDb().delete(stockBalances).where(balanceWhere(second!.itemId));

    const found = await reconcileBalances(ctx, ctx.storeId!);
    expect(found.map((m) => m.itemId)).toEqual([first!.itemId, second!.itemId]);
    expect(found[0]!.actual!.qtyOnHand).toBe("999.000");
    expect(found[0]!.expected.qtyOnHand).toBe(first!.qtyOnHand);
    expect(found[1]!.actual).toBeNull();
    expect((await balance(first!.itemId))!.qtyOnHand).toBe("999.000");

    expect(await reconcileBalances(ctx, ctx.storeId!, { apply: true })).toHaveLength(2);
    expect(await reconcileBalances(ctx, ctx.storeId!)).toEqual([]);
    await assertLedgerInvariants(ctx.storeId!);
    const audits = await getDb().select().from(auditLogs).where(eq(auditLogs.action, "stock.reconcile"));
    expect(audits).toHaveLength(1);
  });
});
