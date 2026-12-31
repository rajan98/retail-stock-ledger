// Items, store items and prices against a real database.
import { and, asc, eq, isNull } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { auditLogs } from "@/core/audit/schema";
import type { AuthSession } from "@/core/auth/provider";
import type { RequestContext } from "@/core/context";
import { buildRequestContext } from "@/core/context/tenant";
import { getDb } from "@/core/db";
import { truncateRsl } from "../../../../tests/integration/test-db";
import {
  contextFor,
  createSuperAdmin,
  memberInput,
  setupOrg,
  storeInput,
  userContext,
} from "../../tenancy/__tests__/fixtures";
import { createMember, createStore } from "../../tenancy/service";
import {
  bulkUpdateStorePricingAction,
  createItemAction,
  removeUnitConversionAction,
  saveUnitConversionAction,
  setItemActiveAction,
  updateItemAction,
  upsertStoreItemAction,
} from "../item-actions";
import { getItem, listItems } from "../queries/items";
import { getStoreItem, listPriceHistory } from "../queries/prices";
import { findItemIds } from "../queries/search";
import {
  brands,
  categories,
  itemGroups,
  itemPriceHistory,
  items,
  itemUnitConversions,
  storeItems,
  units,
} from "../schema";
import {
  bulkUpdateStorePricing,
  createItem,
  deactivateItem,
  lockBaseUnits,
  removeUnitConversion,
  saveUnitConversion,
  setItemActive,
  updateItem,
  upsertStoreItem,
} from "../service/items";
import { getStoreItemPricing, recordPriceChange, type PriceChange } from "../service/prices";
import { itemCreateSchema, itemUpdateSchema, storeItemSchema, unitConversionSchema } from "../validators";

const current = vi.hoisted(() => ({ userId: null as string | null }));

vi.mock("../queries/search", () => ({ findItemIds: vi.fn() }));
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

type Org = Awaited<ReturnType<typeof setupOrg>>;
let a: Org;
let b: Org;
/** Store-level contexts of the owners. */
let ownerA: RequestContext;
let ownerB: RequestContext;
let ownerASecondStore: RequestContext;
let cashier: RequestContext;
let pcs: string;
let box: string;
let kg: string;
let brandId: string;
let paintId: string;
let primerId: string;
let groupId: string;

async function storeContext(userId: string, orgSlug: string, storeCode: string) {
  const ctx = await buildRequestContext(userContext(userId), orgSlug, storeCode);
  if (!ctx) throw new Error(`No access to ${orgSlug}/${storeCode}`);
  return ctx;
}

const form = (name: string, extra: Record<string, unknown> = {}) => ({
  name,
  baseUnitId: pcs,
  trackStock: true,
  ...extra,
});
const create = (name: string, extra: Record<string, unknown> = {}, ctx: RequestContext = ownerA) =>
  createItem(ctx, itemCreateSchema.parse(form(name, extra)));

/** The stored item as the edit form would send it back. */
async function editInput(itemId: string, changes: Record<string, unknown> = {}, ctx: RequestContext = ownerA) {
  const item = (await getItem(ctx, itemId))!;
  return itemUpdateSchema.parse({ ...item, sku: item.sku, ...changes });
}

/** Pricing input based on the saved version, as the form sends it. */
const pricing = async (itemId: string, extra: Record<string, unknown> = {}) =>
  storeItemSchema.parse({
    itemId,
    version: (await getStoreItem(ownerA, itemId))?.version ?? 0,
    priceIncludesTax: true,
    isListed: true,
    ...extra,
  });

const change = (ctx: RequestContext, priceChange: PriceChange) =>
  getDb().transaction((tx) => recordPriceChange(tx, ctx, priceChange));

const historyOf = (itemId: string) =>
  getDb()
    .select()
    .from(itemPriceHistory)
    .where(eq(itemPriceHistory.itemId, itemId))
    .orderBy(asc(itemPriceHistory.createdAt), asc(itemPriceHistory.id));

const rejectsWith = (promise: Promise<unknown>, code: string) => expect(promise).rejects.toMatchObject({ code });

beforeAll(async () => {
  await truncateRsl();
  const admin = await createSuperAdmin();
  a = await setupOrg(admin, "Alpha", "owner-a@example.com", { stores: 2 });
  b = await setupOrg(admin, "Beta", "owner-b@example.com");
  await createStore(a.ctx, storeInput("second"));
  ownerA = await storeContext(a.owner.userId, a.orgSlug, "main");
  ownerASecondStore = await storeContext(a.owner.userId, a.orgSlug, "second");
  ownerB = await storeContext(b.owner.userId, b.orgSlug, "main");
  const member = await createMember(a.ctx, memberInput("cashier@example.com", "cashier", [a.storeId]));
  cashier = await storeContext(member.userId, a.orgSlug, "main");

  const system = await getDb().select().from(units).where(isNull(units.orgId));
  const unit = (code: string) => system.find((u) => u.code === code)!.id;
  [pcs, box, kg] = [unit("PCS"), unit("BOX"), unit("KG")];

  const [brand] = await getDb().insert(brands).values({ orgId: ownerA.orgId, name: "Asian Paints" }).returning();
  brandId = brand!.id;
  const [paint] = await getDb()
    .insert(categories)
    .values({ orgId: ownerA.orgId, name: "Paint", defaultGstRate: "12" })
    .returning();
  paintId = paint!.id;
  const [primer] = await getDb()
    .insert(categories)
    .values({ orgId: ownerA.orgId, name: "Primer", parentId: paintId })
    .returning();
  primerId = primer!.id;
  const [group] = await getDb().insert(itemGroups).values({ orgId: ownerA.orgId, name: "Apex" }).returning();
  groupId = group!.id;
});

describe("createItem", () => {
  it("generates SKUs, defaults the GST rate and writes search text, history and audit", async () => {
    const first = await create("Apex Red 4 LTR", { brandId, categoryId: paintId, shade: "Red", mrp: "450" });
    const second = await create("Plain item", { categoryId: primerId });
    const third = await create("Explicit rate", { categoryId: paintId, gstRate: "5" });
    expect([first.sku, second.sku, third.sku]).toEqual(["ITM-000001", "ITM-000002", "ITM-000003"]);

    const item = (await getItem(ownerA, first.itemId))!;
    expect(item).toMatchObject({ gstRate: "12.00", mrp: "450.00", orgId: ownerA.orgId });
    expect(item.searchText).toContain("asian paints");
    expect((await getItem(ownerA, second.itemId))!.gstRate).toBe("18.00");
    expect((await getItem(ownerA, third.itemId))!.gstRate).toBe("5.00");

    expect(await historyOf(first.itemId)).toMatchObject([
      { priceType: "mrp", oldValue: null, newValue: "450.000000", storeId: null, changedBy: ownerA.userId },
    ]);
    const audit = await getDb()
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.entityId, first.itemId), eq(auditLogs.action, "item.create")));
    expect(audit).toHaveLength(1);
  });

  it("numbers concurrent creates without gaps or duplicates", async () => {
    const created = await Promise.all(Array.from({ length: 8 }, (_, i) => create(`Concurrent ${i}`)));
    expect(created.map((c) => c.sku).sort()).toEqual(
      Array.from({ length: 8 }, (_, i) => `ITM-${String(i + 4).padStart(6, "0")}`),
    );
  });

  it("keeps a manual SKU unique per organization", async () => {
    expect((await create("Manual", { sku: "AP-1" })).sku).toBe("AP-1");
    await rejectsWith(create("Manual again", { sku: "AP-1" }), "CONFLICT");
    expect((await create("Other org", { sku: "AP-1" }, ownerB)).sku).toBe("AP-1");
    expect((await create("Own numbering", {}, ownerB)).sku).toBe("ITM-000001");
  });
});

describe("updateItem", () => {
  it("refuses a stale version and counts one version per edit", async () => {
    const { itemId } = await create("Versioned", { mrp: "100" });
    const stale = await editInput(itemId, { name: "Renamed", mrp: "110" });
    const { version } = await updateItem(ownerA, stale);
    expect(version).toBe(stale.version + 1);
    expect((await getItem(ownerA, itemId))!).toMatchObject({ name: "Renamed", mrp: "110.00", version });
    await rejectsWith(updateItem(ownerA, { ...stale, name: "Lost update" }), "CONFLICT");
    expect((await getItem(ownerA, itemId))!.name).toBe("Renamed");
  });

  it("blocks a base unit change once stock has moved, without touching the version", async () => {
    const { itemId } = await create("Movable");
    await updateItem(ownerA, await editInput(itemId, { baseUnitId: kg }));
    const version = (await getItem(ownerA, itemId))!.version;
    await getDb().transaction((tx) => lockBaseUnits(tx, ownerA, [itemId]));
    expect((await getItem(ownerA, itemId))!).toMatchObject({ baseUnitLocked: true, version });
    await rejectsWith(updateItem(ownerA, await editInput(itemId, { baseUnitId: pcs })), "INVALID_STATE");
    await updateItem(ownerA, await editInput(itemId, { name: "Movable renamed" }));
  });

  it("deactivates and reactivates", async () => {
    const { itemId } = await create("Seasonal");
    await deactivateItem(ownerA, itemId);
    expect((await getItem(ownerA, itemId))!.isActive).toBe(false);
    await setItemActive(ownerA, { id: itemId, isActive: true });
    expect((await getItem(ownerA, itemId))!.isActive).toBe(true);
  });
});

describe("unit conversions", () => {
  const conversion = (itemId: string, unitId: string, factorToBase: string, extra = {}) =>
    unitConversionSchema.parse({
      itemId,
      unitId,
      factorToBase,
      isPurchaseDefault: false,
      isSaleDefault: false,
      ...extra,
    });

  it("adds, updates and removes with one default per use", async () => {
    const { itemId } = await create("Screws");
    await saveUnitConversion(ownerA, conversion(itemId, box, "12", { isPurchaseDefault: true }));
    const { id } = await saveUnitConversion(ownerA, conversion(itemId, kg, "100", { isPurchaseDefault: true }));
    await saveUnitConversion(ownerA, conversion(itemId, box, "24", { isSaleDefault: true }));
    expect((await getItem(ownerA, itemId))!.conversions).toMatchObject([
      { unitCode: "BOX", factorToBase: "24.000000", isPurchaseDefault: false, isSaleDefault: true },
      { unitCode: "KG", factorToBase: "100.000000", isPurchaseDefault: true, isSaleDefault: false },
    ]);
    await rejectsWith(saveUnitConversion(ownerA, conversion(itemId, pcs, "2")), "VALIDATION");
    await rejectsWith(updateItem(ownerA, await editInput(itemId, { baseUnitId: kg })), "VALIDATION");
    await removeUnitConversion(ownerA, { itemId, id });
    expect((await getItem(ownerA, itemId))!.conversions).toHaveLength(1);
    await rejectsWith(removeUnitConversion(ownerA, { itemId, id }), "NOT_FOUND");
    expect(() => conversion(itemId, box, "0")).toThrow();
  });
});

describe("prices", () => {
  it("records a change once and ignores an unchanged value", async () => {
    const { itemId } = await create("Priced", { mrp: "120" });
    await updateItem(ownerA, await editInput(itemId, { mrp: "120.00" }));
    await upsertStoreItem(ownerA, await pricing(itemId, { sellingPrice: "100", reorderLevel: "5" }));
    await upsertStoreItem(ownerA, await pricing(itemId, { sellingPrice: "100.000", reorderLevel: "6" }));
    await upsertStoreItem(ownerA, await pricing(itemId, { sellingPrice: "105" }));
    expect(await historyOf(itemId)).toMatchObject([
      { priceType: "mrp", oldValue: null, newValue: "120.000000" },
      { priceType: "selling", oldValue: null, newValue: "100.000000", storeId: a.storeId },
      { priceType: "selling", oldValue: "100.000000", newValue: "105.000000", source: "manual" },
    ]);
    expect(await getStoreItemPricing(ownerA, itemId)).toMatchObject({
      sellingPrice: "105.000000",
      mrp: "120.00",
      gstRate: "18.00",
      priceIncludesTax: true,
    });
    // The other store has no price of its own.
    expect(await getStoreItemPricing(ownerASecondStore, itemId)).toMatchObject({ sellingPrice: null });
    expect(await getStoreItem(ownerASecondStore, itemId)).toBeNull();
    expect((await listPriceHistory(ownerASecondStore, itemId)).map((r) => r.priceType)).toEqual(["mrp"]);

    // Clearing a price updates the current value; history has no "no price" row.
    await upsertStoreItem(ownerA, await pricing(itemId));
    expect((await getStoreItemPricing(ownerA, itemId))!.sellingPrice).toBeNull();
    expect(await historyOf(itemId)).toHaveLength(3);
  });

  it("updates many items and skips unchanged rows", async () => {
    const one = await create("Bulk one");
    const two = await create("Bulk two");
    const rows = [
      { itemId: one.itemId, version: 0, sellingPrice: "10", reorderLevel: "3" },
      { itemId: two.itemId, version: 0, sellingPrice: null, reorderLevel: null },
    ];
    expect(await bulkUpdateStorePricing(ownerA, { rows })).toEqual({ updated: 1 });
    expect(await bulkUpdateStorePricing(ownerA, { rows })).toEqual({ updated: 0 });
    expect(await getStoreItem(ownerA, one.itemId)).toMatchObject({
      sellingPrice: "10.000000",
      reorderLevel: "3.000",
    });
    expect(await getStoreItem(ownerA, two.itemId)).toBeNull();
    expect(await historyOf(one.itemId)).toHaveLength(1);
    await rejectsWith(bulkUpdateStorePricing(ownerA, { rows: [rows[0]!, rows[0]!] }), "VALIDATION");
  });

  it("rejects saves based on pricing someone else has changed since", async () => {
    const { itemId } = await create("Contested");
    const stale = await pricing(itemId, { sellingPrice: "50" });
    await upsertStoreItem(ownerA, await pricing(itemId, { sellingPrice: "60" }));
    await rejectsWith(upsertStoreItem(ownerA, stale), "CONFLICT");
    const rows = [{ itemId, version: 0, sellingPrice: "50", reorderLevel: "2" }];
    await rejectsWith(bulkUpdateStorePricing(ownerA, { rows }), "CONFLICT");
    expect((await getStoreItem(ownerA, itemId))!.sellingPrice).toBe("60.000000");
  });

  it("rejects a pack size of zero", () => {
    expect(itemCreateSchema.safeParse({ ...form("Zero"), packSize: "0.000" }).error?.issues[0]?.path).toEqual([
      "packSize",
    ]);
  });

  it("shows purchase rates only with cost.view and only in the entry view", async () => {
    const { itemId } = await create("Bought");
    const purchase = { itemId, priceType: "purchase", source: "purchase_post" } as const;
    expect(await change(ownerA, { ...purchase, newValue: "50" })).toBe(true);
    expect(await change(ownerA, { ...purchase, newValue: "50.00" })).toBe(false);
    expect(await change(ownerA, { ...purchase, newValue: "55", entryVisibility: "internal" })).toBe(true);

    const rates = async (ctx: RequestContext) =>
      (await listPriceHistory(ctx, itemId)).map((r) => [r.priceType, r.oldValue, r.newValue]);
    // The internal rate is invisible and never becomes the "old value" of an authorized row.
    expect(await rates(ownerA)).toEqual([["purchase", null, "50.000000"]]);
    expect(await rates({ ...ownerA, entryView: "consolidated" })).toHaveLength(2);
    expect(await rates(cashier)).toEqual([]);
    expect((await listPriceHistory(ownerA, itemId))[0]!.changedByName).toBeTruthy();
  });

  it("keeps price history append-only", async () => {
    const { itemId } = await create("Immutable", { mrp: "9" });
    const appendOnly = { cause: { message: expect.stringContaining("append-only") } };
    await expect(
      getDb().update(itemPriceHistory).set({ newValue: "1" }).where(eq(itemPriceHistory.itemId, itemId)),
    ).rejects.toMatchObject(appendOnly);
    await expect(getDb().delete(itemPriceHistory).where(eq(itemPriceHistory.itemId, itemId))).rejects.toMatchObject(
      appendOnly,
    );
    expect(await historyOf(itemId)).toHaveLength(1);
  });
});

describe("list", () => {
  it("filters, sorts and pages", async () => {
    const primer = await create("Zed primer", { categoryId: primerId, brandId, itemGroupId: groupId });
    await upsertStoreItem(ownerA, await pricing(primer.itemId, { sellingPrice: "99" }));
    await saveUnitConversion(ownerA, {
      itemId: primer.itemId,
      unitId: box,
      factorToBase: "6",
      isPurchaseDefault: true,
      isSaleDefault: false,
    });

    const byCategory = await listItems(ownerA, { categoryId: paintId, sort: { id: "name", desc: true } });
    expect(byCategory.rows[0]).toMatchObject({
      name: "Zed primer",
      brandName: "Asian Paints",
      baseUnitCode: "PCS",
      sellingPrice: "99.000000",
      conversions: [{ unitCode: "BOX", factorToBase: "6.000000" }],
    });
    expect(byCategory.total).toBeGreaterThan(1);
    expect((await listItems(ownerA, { groupId })).total).toBe(1);
    expect((await listItems(ownerA, { brandId: "not-an-id" })).total).toBeGreaterThan(10);

    const byPrice = await listItems(ownerA, { sort: { id: "price", desc: true }, pageSize: 2 });
    expect(byPrice.rows).toHaveLength(2);
    expect(byPrice.rows[0]!.sellingPrice).toBe("99.000000");

    await deactivateItem(ownerA, primer.itemId);
    expect((await listItems(ownerA, { status: "inactive" })).rows.map((r) => r.name)).toEqual(["Zed primer"]);
    expect((await listItems(ownerA, { status: "active", groupId })).total).toBe(0);
  });

  it("keeps the search ranking unless a sort is chosen", async () => {
    const x = await create("Rank A");
    const y = await create("Rank B");
    vi.mocked(findItemIds).mockResolvedValue([y.itemId, x.itemId]);
    expect((await listItems(ownerA, { search: "rank" })).rows.map((r) => r.id)).toEqual([y.itemId, x.itemId]);
    expect((await listItems(ownerA, { search: "rank", page: 2, pageSize: 1 })).rows.map((r) => r.id)).toEqual([
      x.itemId,
    ]);
    const sorted = await listItems(ownerA, { search: "rank", sort: { id: "name", desc: false } });
    expect(sorted.rows.map((r) => r.id)).toEqual([x.itemId, y.itemId]);
    // Ids of another organization never come through.
    expect(await listItems(ownerB, { search: "rank" })).toEqual({ rows: [], total: 0 });
    vi.mocked(findItemIds).mockResolvedValue([]);
    expect(await listItems(ownerA, { search: "none" })).toEqual({ rows: [], total: 0 });
  });
});

describe("tenant isolation", () => {
  it("hides another organization's items from every query and write", async () => {
    const { itemId } = await create("Alpha only", { mrp: "10" });
    await upsertStoreItem(ownerA, await pricing(itemId, { sellingPrice: "8" }));
    const { id: conversionId } = await saveUnitConversion(ownerA, {
      itemId,
      unitId: box,
      factorToBase: "2",
      isPurchaseDefault: false,
      isSaleDefault: false,
    });
    const before = (await getItem(ownerA, itemId))!;

    expect(await getItem(ownerB, itemId)).toBeNull();
    expect((await listItems(ownerB, { pageSize: 100 })).rows.map((r) => r.id)).not.toContain(itemId);
    expect(await listPriceHistory(ownerB, itemId)).toEqual([]);
    expect(await getStoreItemPricing(ownerB, itemId)).toBeNull();
    expect(await getStoreItem(ownerB, itemId)).toBeNull();

    await rejectsWith(updateItem(ownerB, await editInput(itemId, { name: "Hijacked" })), "NOT_FOUND");
    await rejectsWith(setItemActive(ownerB, { id: itemId, isActive: false }), "NOT_FOUND");
    await rejectsWith(upsertStoreItem(ownerB, await pricing(itemId, { sellingPrice: "1" })), "NOT_FOUND");
    await rejectsWith(
      bulkUpdateStorePricing(ownerB, { rows: [{ itemId, version: 0, sellingPrice: "1", reorderLevel: null }] }),
      "NOT_FOUND",
    );
    await rejectsWith(
      saveUnitConversion(ownerB, {
        itemId,
        unitId: kg,
        factorToBase: "3",
        isPurchaseDefault: false,
        isSaleDefault: false,
      }),
      "NOT_FOUND",
    );
    await rejectsWith(removeUnitConversion(ownerB, { itemId, id: conversionId }), "NOT_FOUND");
    const own = await create("Beta item", {}, ownerB);
    await rejectsWith(removeUnitConversion(ownerB, { itemId: own.itemId, id: conversionId }), "NOT_FOUND");
    await rejectsWith(change(ownerB, { itemId, priceType: "mrp", newValue: "1", source: "manual" }), "NOT_FOUND");
    await getDb().transaction((tx) => lockBaseUnits(tx, ownerB, [itemId]));

    expect(await getItem(ownerA, itemId)).toEqual(before);
    expect(await getDb().select().from(storeItems).where(eq(storeItems.itemId, itemId))).toHaveLength(1);
    expect(await getDb().select().from(itemUnitConversions).where(eq(itemUnitConversions.itemId, itemId))).toHaveLength(
      1,
    );
  });

  it("rejects another organization's masters and units", async () => {
    await rejectsWith(create("x", { brandId }, ownerB), "NOT_FOUND");
    await rejectsWith(create("x", { categoryId: paintId }, ownerB), "NOT_FOUND");
    await rejectsWith(create("x", { itemGroupId: groupId }, ownerB), "NOT_FOUND");
    const [own] = await getDb().insert(units).values({ orgId: ownerA.orgId, code: "TIN", name: "Tin" }).returning();
    await rejectsWith(create("x", { baseUnitId: own!.id }, ownerB), "NOT_FOUND");
    await rejectsWith(create("x", { packUnitId: own!.id, packSize: "1" }, ownerB), "NOT_FOUND");
    await create("Tinned", { baseUnitId: own!.id });
    expect(await getDb().select().from(items).where(eq(items.name, "x"))).toEqual([]);
  });
});

describe("authorization", () => {
  it("lets a cashier read but not write", async () => {
    const { itemId } = await create("Counter item");
    expect((await getItem(cashier, itemId))!.name).toBe("Counter item");
    await rejectsWith(create("Nope", {}, cashier), "FORBIDDEN");
    await rejectsWith(updateItem(cashier, await editInput(itemId)), "FORBIDDEN");
    await rejectsWith(setItemActive(cashier, { id: itemId, isActive: false }), "FORBIDDEN");
    await rejectsWith(upsertStoreItem(cashier, await pricing(itemId, { sellingPrice: "1" })), "FORBIDDEN");

    current.userId = cashier.userId;
    const tenant = { orgSlug: a.orgSlug, storeCode: "main" };
    const forbidden = { ok: false, error: { code: "FORBIDDEN" } };
    const conversion = { itemId, unitId: box, factorToBase: "2", isPurchaseDefault: false, isSaleDefault: false };
    expect(await createItemAction(tenant, form("Nope"))).toMatchObject(forbidden);
    expect(await updateItemAction(tenant, await editInput(itemId))).toMatchObject(forbidden);
    expect(await setItemActiveAction(tenant, { id: itemId, isActive: false })).toMatchObject(forbidden);
    expect(await saveUnitConversionAction(tenant, conversion)).toMatchObject(forbidden);
    expect(await removeUnitConversionAction(tenant, { itemId, id: itemId })).toMatchObject(forbidden);
    expect(await upsertStoreItemAction(tenant, await pricing(itemId))).toMatchObject(forbidden);
    expect(
      await bulkUpdateStorePricingAction(tenant, {
        rows: [{ itemId, version: 0, sellingPrice: "1", reorderLevel: "" }],
      }),
    ).toMatchObject(forbidden);
  });

  it("runs the actions for a writer of the tenant only", async () => {
    current.userId = a.owner.userId;
    const tenant = { orgSlug: a.orgSlug, storeCode: "main" };
    const created = await createItemAction(tenant, form("Via action", { mrp: "5", gstRate: "" }));
    expect(created).toMatchObject({ ok: true });
    const itemId = created.ok ? created.data.itemId : "";
    expect(await upsertStoreItemAction(tenant, await pricing(itemId, { sellingPrice: "4" }))).toMatchObject({
      ok: true,
    });
    expect(await createItemAction({ orgSlug: b.orgSlug }, form("x"))).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
    // The org-level context has no store, so store pricing needs one.
    expect(await upsertStoreItemAction({ orgSlug: a.orgSlug }, await pricing(itemId))).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
    expect((await contextFor(a.owner.userId, a.orgSlug)).storeId).toBeNull();
  });
});
