// Brands, categories, item groups and units: services and actions.
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { auditLogs } from "@/core/audit/schema";
import type { AuthSession } from "@/core/auth/provider";
import type { RequestContext, UserContext } from "@/core/context";
import { getDb } from "@/core/db";
import { createMember } from "@/modules/tenancy/service";
import { contextFor, createSuperAdmin, memberInput, setupOrg } from "@/modules/tenancy/__tests__/fixtures";
import { truncateRsl } from "../../../../tests/integration/test-db";
import {
  createBrandAction,
  createCategoryAction,
  createItemGroupAction,
  createUnitAction,
  updateBrandAction,
  updateCategoryAction,
  updateItemGroupAction,
  updateUnitAction,
} from "../masters-actions";
import { listBrands, listCategories, listItemGroups, listUnits } from "../queries/masters";
import { brands, categories, items, itemGroups, units } from "../schema";
import {
  createBrand,
  createCategory,
  createItemGroup,
  createUnit,
  updateBrand,
  updateCategory,
  updateItemGroup,
  updateUnit,
} from "../service/masters";
import { createItem } from "../service/items";
import { brandSchema, categorySchema, itemCreateSchema, itemGroupSchema, unitSchema } from "../validators";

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

type Org = Awaited<ReturnType<typeof setupOrg>>;
let admin: UserContext;
let a: Org;
let b: Org;
let manager: string;
let cashier: string;
let viewer: string;

const brand = (name: string) => brandSchema.parse({ name });
const category = (name: string, parentId?: string, defaultGstRate?: string) =>
  categorySchema.parse({ name, parentId, defaultGstRate });
const group = (name: string, brandId?: string, categoryId?: string) =>
  itemGroupSchema.parse({ name, brandId, categoryId });
const unit = (code: string, allowsDecimal = false) => unitSchema.parse({ code, name: code, allowsDecimal });

const auditActions = async (ctx: RequestContext, entityId: string) =>
  (
    await getDb()
      .select({ action: auditLogs.action })
      .from(auditLogs)
      .where(and(eq(auditLogs.orgId, ctx.orgId), eq(auditLogs.entityId, entityId)))
  )
    .map((row) => row.action)
    .sort();

const systemUnit = async (code: string) => {
  const found = (await listUnits(a.ctx)).find((u) => u.code === code);
  if (!found) throw new Error(`Missing system unit ${code}`);
  return found;
};

beforeAll(async () => {
  await truncateRsl();
  admin = await createSuperAdmin();
  a = await setupOrg(admin, "Alpha", "owner-a@example.com");
  b = await setupOrg(admin, "Beta", "owner-b@example.com");
  manager = (await createMember(a.ctx, memberInput("manager@example.com", "manager"))).userId;
  cashier = (await createMember(a.ctx, memberInput("cashier@example.com", "cashier", [a.storeId]))).userId;
  viewer = (await createMember(a.ctx, memberInput("viewer@example.com", "viewer"))).userId;
});

describe("brands", () => {
  it("are unique per organization, ignoring case", async () => {
    const { id } = await createBrand(a.ctx, brand("Asian Paints"));
    await expect(createBrand(a.ctx, brand("ASIAN paints"))).rejects.toMatchObject({ code: "CONFLICT" });
    const other = await createBrand(a.ctx, brand("Berger"));
    await expect(updateBrand(a.ctx, { id: other.id, name: "asian paints", isActive: true })).rejects.toMatchObject({
      code: "CONFLICT",
    });
    await expect(createBrand(b.ctx, brand("Asian Paints"))).resolves.toHaveProperty("id");
    expect(await auditActions(a.ctx, id)).toEqual(["brand.create"]);
  });

  it("are deactivated and reactivated, not deleted", async () => {
    const { id } = await createBrand(a.ctx, brand("Nerolac"));
    await updateBrand(a.ctx, { id, name: "Nerolac", isActive: false });
    expect((await listBrands(a.ctx)).find((x) => x.id === id)).toMatchObject({ isActive: false });
    await updateBrand(a.ctx, { id, name: "Nerolac", isActive: true });
    await updateBrand(a.ctx, { id, name: "Kansai Nerolac", isActive: true });
    expect(await auditActions(a.ctx, id)).toEqual([
      "brand.activate",
      "brand.create",
      "brand.deactivate",
      "brand.update",
    ]);
  });

  it("rewrite the search text of their items when renamed", async () => {
    const { id } = await createBrand(a.ctx, brand("Fevicol"));
    const [item] = await getDb()
      .insert(items)
      .values({
        orgId: a.ctx.orgId,
        sku: "T-1",
        name: "Marine 2 KG",
        brandId: id,
        baseUnitId: (await systemUnit("PCS")).id,
        gstRate: "18",
        searchText: "marine 2 kg fevicol",
      })
      .returning({ id: items.id });
    await updateBrand(a.ctx, { id, name: "Pidilite", isActive: true });
    const [row] = await getDb().select({ searchText: items.searchText }).from(items).where(eq(items.id, item!.id));
    expect(row?.searchText).toBe("marine 2 kg pidilite");
  });
});

describe("categories", () => {
  it("are unique among siblings, ignoring case", async () => {
    const paint = await createCategory(a.ctx, category("Paint", undefined, "18"));
    const hardware = await createCategory(a.ctx, category("Hardware"));
    await createCategory(a.ctx, category("Primer", paint.id));
    await expect(createCategory(a.ctx, category("PRIMER", paint.id))).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(createCategory(a.ctx, category("paint"))).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(createCategory(a.ctx, category("Primer", hardware.id))).resolves.toHaveProperty("id");

    const list = await listCategories(a.ctx);
    expect(list.find((c) => c.id === paint.id)).toMatchObject({ defaultGstRate: "18.00" });
    expect(list.map((c) => c.path)).toContain("Paint › Primer");
  });

  it("reject cycles and trees deeper than five levels", async () => {
    const ids: string[] = [];
    for (let level = 1; level <= 5; level += 1) {
      ids.push((await createCategory(a.ctx, category(`L${level}`, ids.at(-1)))).id);
    }
    await expect(createCategory(a.ctx, category("L6", ids[4]))).rejects.toMatchObject({ code: "VALIDATION" });

    const move = (id: string, name: string, parentId: string | null) =>
      updateCategory(a.ctx, { id, name, parentId, sortOrder: 0, defaultGstRate: null, isActive: true });
    await expect(move(ids[0]!, "L1", ids[0]!)).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(move(ids[0]!, "L1", ids[2]!)).rejects.toMatchObject({ code: "VALIDATION" });

    // A two-level subtree fits under level 3 but not under level 4.
    const sub = await createCategory(a.ctx, category("Sub"));
    await createCategory(a.ctx, category("Leaf", sub.id));
    await expect(move(sub.id, "Sub", ids[3]!)).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(move(sub.id, "Sub", ids[2]!)).resolves.toBeUndefined();
  });
});

describe("item groups", () => {
  it("keep names unique and accept only the organization's brand and category", async () => {
    const own = await createBrand(a.ctx, brand("Dulux"));
    const ownCategory = await createCategory(a.ctx, category("Emulsion"));
    const foreignBrand = await createBrand(b.ctx, brand("Foreign"));
    const foreignCategory = await createCategory(b.ctx, category("Foreign"));

    const { id } = await createItemGroup(a.ctx, group("Weathershield", own.id, ownCategory.id));
    await expect(createItemGroup(a.ctx, group("weatherSHIELD"))).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(createItemGroup(a.ctx, group("X", foreignBrand.id))).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(createItemGroup(a.ctx, group("Y", undefined, foreignCategory.id))).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(
      updateItemGroup(a.ctx, {
        id,
        name: "Weathershield",
        brandId: foreignBrand.id,
        categoryId: null,
        isActive: true,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    const [row] = await getDb().select().from(itemGroups).where(eq(itemGroups.id, id));
    expect(row).toMatchObject({ brandId: own.id, categoryId: ownCategory.id });
  });
});

describe("units", () => {
  it("protects system units and system codes", async () => {
    const kg = await systemUnit("KG");
    await expect(
      updateUnit(a.ctx, { id: kg.id, code: "KG", name: "Kilo", allowsDecimal: false, isActive: false }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(createUnit(a.ctx, unit("kg"))).rejects.toMatchObject({ code: "CONFLICT" });

    const drum = await createUnit(a.ctx, unit("drum"));
    await expect(createUnit(a.ctx, unit("DRUM"))).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(
      updateUnit(a.ctx, { id: drum.id, code: "LTR", name: "Drum", allowsDecimal: false, isActive: true }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(createUnit(b.ctx, unit("DRUM"))).resolves.toHaveProperty("id");
    const [row] = await getDb().select().from(units).where(eq(units.id, kg.id));
    expect(row).toMatchObject({ name: "Kilogram", isActive: true, orgId: null });
  });

  it("keeps decimals allowed once items with stock use the unit", async () => {
    const { id } = await createUnit(a.ctx, unit("ROLLM", true));
    const item = await createItem(a.ctx, itemCreateSchema.parse({ name: "Wire", baseUnitId: id, trackStock: true }));
    await getDb().update(items).set({ baseUnitLocked: true }).where(eq(items.id, item.itemId));
    await expect(
      updateUnit(a.ctx, { id, code: "ROLLM", name: "Metres", allowsDecimal: false, isActive: true }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("lists system and own units, keeping inactive ones only on the management list", async () => {
    const { id } = await createUnit(a.ctx, unit("TIN"));
    await updateUnit(a.ctx, { id, code: "TIN", name: "Tin", allowsDecimal: false, isActive: false });
    expect((await listUnits(a.ctx)).map((u) => u.code)).not.toContain("TIN");
    const managed = await listUnits(a.ctx, { includeInactive: true });
    expect(managed.find((u) => u.id === id)).toMatchObject({ isActive: false, isSystem: false });
    expect(managed.find((u) => u.code === "PCS")).toMatchObject({ isSystem: true });
    expect((await listUnits(b.ctx, { includeInactive: true })).map((u) => u.id)).not.toContain(id);
  });
});

describe("tenant isolation", () => {
  it("never reads or changes another organization's masters", async () => {
    const brandId = (await createBrand(a.ctx, brand("Secret brand"))).id;
    const categoryId = (await createCategory(a.ctx, category("Secret category"))).id;
    const groupId = (await createItemGroup(a.ctx, group("Secret group"))).id;
    const unitId = (await createUnit(a.ctx, unit("SECRET"))).id;

    expect((await listBrands(b.ctx)).map((x) => x.id)).not.toContain(brandId);
    expect((await listCategories(b.ctx)).map((x) => x.id)).not.toContain(categoryId);
    expect((await listItemGroups(b.ctx)).map((x) => x.id)).not.toContain(groupId);
    expect((await listUnits(b.ctx)).map((x) => x.id)).not.toContain(unitId);

    const notFound = { code: "NOT_FOUND" };
    await expect(updateBrand(b.ctx, { id: brandId, name: "Taken", isActive: false })).rejects.toMatchObject(notFound);
    const fields = { sortOrder: 0, defaultGstRate: null, isActive: false };
    await expect(
      updateCategory(b.ctx, { id: categoryId, name: "Taken", parentId: null, ...fields }),
    ).rejects.toMatchObject(notFound);
    await expect(createCategory(b.ctx, category("Child", categoryId))).rejects.toMatchObject(notFound);
    await expect(
      updateItemGroup(b.ctx, { id: groupId, name: "Taken", brandId: null, categoryId: null, isActive: false }),
    ).rejects.toMatchObject(notFound);
    await expect(
      updateUnit(b.ctx, { id: unitId, code: "TAKEN", name: "Taken", allowsDecimal: false, isActive: false }),
    ).rejects.toMatchObject(notFound);

    const [b1] = await getDb().select().from(brands).where(eq(brands.id, brandId));
    const [c1] = await getDb().select().from(categories).where(eq(categories.id, categoryId));
    expect([b1, c1].map((row) => [row?.name, row?.isActive])).toEqual([
      ["Secret brand", true],
      ["Secret category", true],
    ]);
  });
});

describe("master actions", () => {
  it("need a session and membership", async () => {
    current.userId = null;
    expect(await createBrandAction({ orgSlug: a.orgSlug }, { name: "X" })).toMatchObject({
      ok: false,
      error: { code: "UNAUTHENTICATED" },
    });
    current.userId = a.owner.userId;
    expect(await createBrandAction({ orgSlug: b.orgSlug }, { name: "X" })).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
  });

  it("are forbidden for cashiers and viewers", async () => {
    const tenant = { orgSlug: a.orgSlug };
    const id = "01900000-0000-7000-8000-000000000000";
    for (const userId of [cashier, viewer]) {
      current.userId = userId;
      const results = await Promise.all([
        createBrandAction(tenant, { name: "Nope" }),
        updateBrandAction(tenant, { id, name: "Nope", isActive: true }),
        createCategoryAction(tenant, { name: "Nope" }),
        updateCategoryAction(tenant, { id, name: "Nope", isActive: true }),
        createItemGroupAction(tenant, { name: "Nope" }),
        updateItemGroupAction(tenant, { id, name: "Nope", isActive: true }),
        createUnitAction(tenant, { code: "NOPE", name: "Nope", allowsDecimal: false }),
        updateUnitAction(tenant, { id, code: "NOPE", name: "Nope", allowsDecimal: false, isActive: true }),
      ]);
      for (const result of results) expect(result).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    }
    // Services check the permission themselves too.
    const cashierCtx = await contextFor(cashier, a.orgSlug);
    await expect(createBrand(cashierCtx, brand("Nope"))).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await listBrands(cashierCtx)).length).toBeGreaterThan(0);
  });

  it("let managers write, with field errors and conflicts reported", async () => {
    current.userId = manager;
    const tenant = { orgSlug: a.orgSlug };
    expect(await createBrandAction(tenant, { name: "Jotun" })).toMatchObject({ ok: true });
    expect(await createBrandAction(tenant, { name: "jotun" })).toMatchObject({
      ok: false,
      error: { code: "CONFLICT", message: "A brand with this name already exists." },
    });
    const invalid = await createCategoryAction(tenant, { name: "", defaultGstRate: "101" });
    expect(invalid).toMatchObject({ ok: false, error: { code: "VALIDATION" } });
    expect(!invalid.ok && Object.keys(invalid.error.fieldErrors ?? {}).sort()).toEqual(["defaultGstRate", "name"]);
    expect(await createUnitAction(tenant, { code: "can", name: "Can", allowsDecimal: false })).toMatchObject({
      ok: true,
    });
  });
});
