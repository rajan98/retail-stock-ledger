// Stock list, stock card, on-hand helpers and the stock-aware item search (spec modules/inventory §4).
import { and, eq, isNull } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { AuthSession } from "@/core/auth/provider";
import type { RequestContext } from "@/core/context";
import { buildRequestContext } from "@/core/context/tenant";
import { getDb, withTransaction } from "@/core/db";
import { todayInStore } from "@/core/dates";
import { newId } from "@/core/ids";
import { truncateRsl } from "../../../../tests/integration/test-db";
import { units } from "../../catalog/schema";
import { createItem, setItemActive, upsertStoreItem } from "../../catalog/service/items";
import { createBrand, createCategory } from "../../catalog/service/masters";
import { brandSchema, categorySchema, itemCreateSchema, storeItemSchema } from "../../catalog/validators";
import { createMember, createStore } from "../../tenancy/service";
import { createSuperAdmin, memberInput, setupOrg, storeInput, userContext } from "../../tenancy/__tests__/fixtures";
import { recordStockMovements } from "../ledger";
import { searchItemsWithStock } from "../queries/search-with-stock";
import {
  getItemStockCard,
  getOnHandQuantities,
  getStockList,
  listLowStockItemIds,
  stockStatusOf,
  type StockListParams,
} from "../queries/stock";
import { createCount, postCount, saveCountEntries } from "../service/counts";
import { getCount } from "../queries/counts";
import { searchItemsWithStockAction } from "../stock-actions";
import { countCreateSchema } from "../validators";

const current = vi.hoisted(() => ({ userId: null as string | null }));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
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

let orgSlug: string;
let owner: RequestContext;
let cashier: RequestContext;
let otherStore: RequestContext;
let otherOrg: RequestContext;
let pcs: string;
const id: Record<string, string> = {};
let brandId: string;
let categoryId: string;

async function storeContext(slug: string, userId: string, code = "main") {
  const context = await buildRequestContext(userContext(userId), slug, code);
  if (!context) throw new Error("no access");
  return context;
}

async function newItem(name: string, extra: Record<string, unknown> = {}) {
  const input = itemCreateSchema.parse({ name, baseUnitId: pcs, trackStock: true, ...extra });
  return (await createItem(owner, input)).itemId;
}

const reorderAt = (itemId: string, reorderLevel: string) =>
  upsertStoreItem(
    owner,
    storeItemSchema.parse({ itemId, version: 0, reorderLevel, priceIncludesTax: true, isListed: true }),
  );

const move = (
  itemId: string,
  movementType: "purchase" | "sale",
  qty: string,
  unitCost?: string,
  entryVisibility: "authorized" | "internal" = "authorized",
) =>
  withTransaction(owner, (tx) =>
    recordStockMovements(tx, owner, [{ itemId, movementType, qty, unitCost }], {
      docType: movementType === "sale" ? "sale" : "purchase_bill",
      docId: newId(),
      businessDate: todayInStore(owner),
      entryVisibility,
      confirmNegative: true,
    }),
  );

const names = async (params: StockListParams = {}, ctx = owner) =>
  (await getStockList(ctx, { pageSize: 100, ...params })).rows.map((row) => row.name);
const rowOf = async (key: string, ctx = owner) =>
  (await getStockList(ctx, { pageSize: 100 })).rows.find((row) => row.itemId === id[key])!;

beforeAll(async () => {
  await truncateRsl();
  const admin = await createSuperAdmin();
  const a = await setupOrg(admin, "Alpha Paints", "owner-a@example.com", { stores: 2 });
  const b = await setupOrg(admin, "Beta Hardware", "owner-b@example.com");
  await createStore(a.ctx, storeInput("two"));
  const member = await createMember(a.ctx, memberInput("cashier@example.com", "cashier", [a.storeId]));
  orgSlug = a.orgSlug;
  owner = await storeContext(a.orgSlug, a.owner.userId);
  cashier = await storeContext(a.orgSlug, member.userId);
  otherStore = await storeContext(a.orgSlug, a.owner.userId, "two");
  otherOrg = await storeContext(b.orgSlug, b.owner.userId);
  const [unit] = await getDb()
    .select()
    .from(units)
    .where(and(isNull(units.orgId), eq(units.code, "PCS")));
  pcs = unit!.id;

  brandId = (await createBrand(owner, brandSchema.parse({ name: "Asian" }))).id;
  categoryId = (await createCategory(owner, categorySchema.parse({ name: "Paint" }))).id;
  const sub = (await createCategory(owner, categorySchema.parse({ name: "Primer", parentId: categoryId }))).id;

  id.plenty = await newItem("Alpha primer", { brandId, categoryId: sub });
  id.low = await newItem("Bravo emulsion", { brandId });
  id.out = await newItem("Charlie putty", { categoryId });
  id.negative = await newItem("Delta thinner");
  id.never = await newItem("Echo brush");
  id.service = await newItem("Tinting charge", { trackStock: false });
  id.gone = await newItem("Old stock item");
  id.goneWithStock = await newItem("Old item with stock");
  await reorderAt(id.plenty, "5");
  await reorderAt(id.low, "5");
  await reorderAt(id.out, "0");

  await move(id.plenty, "purchase", "20", "10");
  await move(id.low, "purchase", "5", "40");
  await move(id.out, "purchase", "2", "7");
  await move(id.out, "sale", "2");
  await move(id.negative, "sale", "1");
  await move(id.goneWithStock, "purchase", "1", "3");
  await setItemActive(owner, { id: id.gone, isActive: false });
  await setItemActive(owner, { id: id.goneWithStock, isActive: false });
});

describe("stock status", () => {
  it("takes the worst status that applies", () => {
    expect(stockStatusOf("-1", null)).toBe("negative");
    expect(stockStatusOf("0.000", "5")).toBe("out");
    expect(stockStatusOf("5", "5.000")).toBe("low");
    expect(stockStatusOf("5.001", "5")).toBe("ok");
    expect(stockStatusOf("1", null)).toBe("ok");
  });
});

describe("getStockList", () => {
  it("lists tracked items with value, leaving out inactive ones without stock", async () => {
    expect(await names()).toEqual([
      "Alpha primer",
      "Bravo emulsion",
      "Charlie putty",
      "Delta thinner",
      "Echo brush",
      "Old item with stock",
    ]);
    expect(await rowOf("plenty")).toMatchObject({
      qtyOnHand: "20.000",
      avgCost: "10.000000",
      stockValue: "200.00",
      brandName: "Asian",
      reorderLevel: "5.000",
      status: "ok",
    });
    expect(await rowOf("never")).toMatchObject({ qtyOnHand: "0", avgCost: null, stockValue: null, status: "out" });
  });

  it("filters by status, brand, category and search, and sorts and pages", async () => {
    expect(await names({ status: "low" })).toEqual(["Bravo emulsion", "Charlie putty"]);
    expect(await names({ status: "out" })).toEqual(["Charlie putty", "Delta thinner", "Echo brush"]);
    expect(await names({ status: "negative" })).toEqual(["Delta thinner"]);
    expect(await names({ status: "ok" })).toEqual(["Alpha primer", "Old item with stock"]);
    expect(await names({ brandId })).toEqual(["Alpha primer", "Bravo emulsion"]);
    expect(await names({ categoryId })).toEqual(["Alpha primer", "Charlie putty"]);
    expect(await names({ search: "emulsion" })).toEqual(["Bravo emulsion"]);
    expect(await names({ search: "emulsion", status: "ok" })).toEqual([]);
    const page = await getStockList(owner, { sort: { id: "onHand", desc: true }, pageSize: 2 });
    expect(page.total).toBe(6);
    expect(page.rows.map((r) => r.name)).toEqual(["Alpha primer", "Bravo emulsion"]);
  });

  it("hides costs from a cashier", async () => {
    const rows = (await getStockList(cashier)).rows;
    expect(rows.every((row) => row.avgCost === null && row.stockValue === null)).toBe(true);
    expect(rows.find((row) => row.itemId === id.plenty)!.qtyOnHand).toBe("20.000");
  });

  it("is limited to the store and organization", async () => {
    const other = (await getStockList(otherStore)).rows;
    expect(other.find((row) => row.itemId === id.plenty)).toMatchObject({ qtyOnHand: "0", reorderLevel: null });
    expect((await getStockList(otherOrg)).total).toBe(0);
  });
});

describe("low stock and on hand for the item list and picker", () => {
  it("lists the low items and on-hand quantities of tracked items", async () => {
    expect((await listLowStockItemIds(owner)).sort()).toEqual([id.low, id.out].sort());
    expect(await listLowStockItemIds(otherStore)).toEqual([]);
    expect(await getOnHandQuantities(owner, [id.plenty!, id.never!, id.service!, "nonsense"])).toEqual({
      [id.plenty!]: "20.000",
      [id.never!]: "0",
    });
  });

  it("adds the on hand to search results, without costs", async () => {
    const results = await searchItemsWithStock(owner, "primer");
    expect(results[0]).toMatchObject({ id: id.plenty, onHand: "20.000" });
    expect((await searchItemsWithStock(owner, "tinting"))[0]!.onHand).toBeNull();
    expect((await searchItemsWithStock(otherStore, "primer"))[0]!.onHand).toBe("0");

    current.userId = cashier.userId;
    const result = await searchItemsWithStockAction({ orgSlug, storeCode: "main" }, { query: "primer" });
    expect(result).toMatchObject({ ok: true, data: [{ onHand: "20.000" }] });
    const denied = await searchItemsWithStockAction({ orgSlug, storeCode: "two" }, { query: "primer" });
    expect(denied).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
    current.userId = null;
  });
});

describe("getItemStockCard", () => {
  it("shows the balance, running quantities and links to the documents", async () => {
    const { id: countId } = await createCount(
      owner,
      countCreateSchema.parse({ countDate: todayInStore(owner), scope: "custom", itemIds: [id.low] }),
    );
    const line = (await getCount(owner, countId))!.lines[0]!;
    await saveCountEntries(owner, { countId, entries: [{ lineId: line.lineId, countedQty: "4" }] });
    const { docNumber } = await postCount(owner, { id: countId, version: (await getCount(owner, countId))!.version });

    const card = (await getItemStockCard(owner, id.low!))!;
    expect(card.stock).toMatchObject({ qtyOnHand: "4.000", stockValue: "160.00", status: "low" });
    expect(card.movements.total).toBe(2);
    expect(card.movements.rows[0]).toMatchObject({
      movementType: "count_out",
      balanceQtyAfter: "4.000",
      value: "40.00",
      docLabel: "Stock count",
      docNumber,
      docPath: `stock/counts/${countId}`,
    });
    expect(card.movements.rows[1]).toMatchObject({ docLabel: "Purchase bill", docNumber: null, docPath: null });

    const seen = (await getItemStockCard(cashier, id.low!))!;
    expect(seen.stock).toMatchObject({ avgCost: null, stockValue: null });
    expect(seen.movements.rows[0]).toMatchObject({ balanceQtyAfter: "4.000", unitCost: null, value: null });

    expect((await getItemStockCard(otherStore, id.low!))!.movements.total).toBe(0);
    expect(await getItemStockCard(otherOrg, id.low!)).toBeNull();
    expect(await getItemStockCard(owner, "nonsense")).toBeNull();
  });

  it("suppresses cost, value and dates of items with hidden movements", async () => {
    await move(id.plenty!, "purchase", "5", "50", "internal");
    expect(await rowOf("plenty")).toMatchObject({
      qtyOnHand: "25.000",
      avgCost: null,
      stockValue: null,
      lastPurchaseDate: null,
    });
    const card = (await getItemStockCard(owner, id.plenty!))!;
    expect(card.movements.total).toBe(1);
    expect(card.movements.rows[0]).toMatchObject({ balanceQtyAfter: null, unitCost: null });
    const consolidated = { ...owner, entryView: "consolidated" as const };
    expect(await rowOf("plenty", consolidated)).toMatchObject({ avgCost: "18.000000", stockValue: "450.00" });
    expect((await getItemStockCard(consolidated, id.plenty!))!.movements.total).toBe(2);
  });
});
