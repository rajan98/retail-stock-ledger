// Item search, aliases and their actions (spec modules/catalog §2.6-2.7, §7) on items modelled on the legacy ledger.
import { and, eq, isNull } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { auditLogs } from "@/core/audit/schema";
import type { AuthSession } from "@/core/auth/provider";
import type { RequestContext } from "@/core/context";
import { buildRequestContext } from "@/core/context/tenant";
import { getDb, withTransaction } from "@/core/db";
import { newId } from "@/core/ids";
import { setSetting } from "@/core/settings";
import { truncateRsl } from "../../../../tests/integration/test-db";
import { createMember, createStore } from "../../tenancy/service";
import { createSuperAdmin, memberInput, setupOrg, storeInput, userContext } from "../../tenancy/__tests__/fixtures";
import { addAliasAction, removeAliasAction, searchItemsAction } from "../alias-actions";
import { itemSearchText } from "../naming";
import { suppliers } from "../../parties/schema";
import { listItemAliases } from "../queries/aliases";
import { findItemIds, searchItems } from "../queries/search";
import { brands, itemAliases, items, storeItems, units } from "../schema";
import { addAlias, removeAlias, resolveItemByAlias } from "../service/aliases";
import { updatePreferences } from "../service/preferences";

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
let a: Org;
let b: Org;
let store: RequestContext;
let otherStore: RequestContext;
let storeB: RequestContext;
let unitId: string;
const id: Record<string, string> = {};

const SUPPLIER_A = newId();
const SUPPLIER_B = newId();

// [key, brand, name]; spellings as messy as the ledger's (spec 01 §2).
const CATALOG: [string, string | null, string][] = [
  ["heatx500", "Fevicol", "Fevocol HeatX NF 500ml"],
  ["heatx1", "Fevicol", "Fevocol HeatX NF 1Lit"],
  ["heatx5", "Fevicol", "Fevocol HeatX NF 5 Ltr"],
  ["heatx20", "Fevicol", "Fevocol HeatX NF 20 Litre"],
  ["ddl1", "Fevicol", "Fevicol DDL (1-KG PP)"],
  ["ddl500", "Fevicol", "Fevicol DDL 500 gm"],
  ["sh1", "Fevicol", "Fevicol SH 1 Kg"],
  ["shOld", "Fevicol", "Fevicol SH Old Pack 1 Kg"],
  ["marine2", "Fevicol", "Fevicol Marine NF 2 KG"],
  ["sr998", "Fevicol", "Fevicol SR 998 1L"],
  ["red4", "Urban Coat", "UC Exterior Emulsion Dark Shade Signal Red Plus 4-Lit"],
  ["phirozi1", "Urban Coat", "UC Exterior Emulsion Dark Shade Phirozi 1 L"],
  ["white20", "Urban Coat", "UC Interior Emulsion White 20 L"],
  ["primer", "Urban Coat", "UC Wall Primer 1.5 Litre"],
  ["araldite36", "Araldite", "Araldite Standard 36gm"],
  ["araldite100", "Araldite", "Araldite Standard 100 gm"],
  ["klear", "Araldite", "Araldite Klear 90 g"],
  ["putty40", "Birla", "Birla Putty 40Kg Bag"],
  ["wallcare5", "Birla", "Birla White Putty (Wall Care) 5 Kg"],
  ["cement1", "Birla", "Birla White Cement 1 Kg"],
  ["cement5", "Birla", "Birla White Cement 5 Kg"],
  ["yellow", "Unitint", "Unitint Stainer Yellow 100 ml"],
  ["red", "Unitint", "Unitint Stainer Fast Red 100 ml"],
  ["blue", "Unitint", "Unitint Stainer Blue 100 ml"],
  ["terminator1", "Terminator", "Terminator Termite Liquid 1 L"],
  ["wudfin", "WudFin", "WudFin PU Clear 1 L"],
  ["showcase", "Showcase", "Showcase Wood Polish 500 ml"],
  ["hinge", null, "SS Door Hinge 4 inch"],
  ["brush", null, "Paint Brush 4 inch"],
  ["roller", null, "Roller HX 1"],
];

async function insertBrand(orgId: string, name: string) {
  const [row] = await getDb().insert(brands).values({ orgId, name }).returning({ id: brands.id });
  return row!.id;
}

async function insertItem(
  orgId: string,
  values: { name: string; sku: string; brandId?: string | null; brandName?: string | null; isActive?: boolean },
) {
  const { brandName, ...item } = values;
  const [row] = await getDb()
    .insert(items)
    .values({
      orgId,
      ...item,
      baseUnitId: unitId,
      gstRate: "18",
      searchText: itemSearchText({ name: item.name, brandName }),
    })
    .returning({ id: items.id });
  return row!.id;
}

const storeContext = async (org: Org, code: string) =>
  (await buildRequestContext(userContext(org.owner.userId), org.orgSlug, code))!;

const names = async (query: string, options?: Parameters<typeof searchItems>[2], ctx = store) =>
  (await searchItems(ctx, query, options)).map((r) => r.name);

const itemName = (key: string) => CATALOG.find(([k]) => k === key)![2];

beforeAll(async () => {
  await truncateRsl();
  const admin = await createSuperAdmin();
  a = await setupOrg(admin, "Alpha", "owner-a@example.com", { stores: 2 });
  b = await setupOrg(admin, "Beta", "owner-b@example.com");
  await createStore(a.ctx, storeInput("two"));
  store = await storeContext(a, "main");
  otherStore = await storeContext(a, "two");
  storeB = await storeContext(b, "main");

  const [pcs] = await getDb()
    .select({ id: units.id })
    .from(units)
    .where(and(isNull(units.orgId), eq(units.code, "PCS")));
  unitId = pcs!.id;

  const brandIds: Record<string, string> = {};
  let sku = 0;
  for (const [key, brand, name] of CATALOG) {
    if (brand) brandIds[brand] ??= await insertBrand(a.orgId, brand);
    id[key] = await insertItem(a.orgId, {
      name,
      sku: key === "heatx20" ? "HX-1" : `ITM-${String(++sku).padStart(6, "0")}`,
      brandId: brand ? brandIds[brand] : null,
      brandName: brand,
      isActive: key !== "shOld",
    });
  }
  // The same catalog name in another organization, to catch leaks.
  id.betaHeatx = await insertItem(b.orgId, { name: "Fevicol HeatX NF 1 L Beta", sku: "HX-1" });

  await getDb()
    .insert(suppliers)
    .values(
      [SUPPLIER_A, SUPPLIER_B].map((supplierId, i) => ({
        id: supplierId,
        orgId: a.orgId,
        code: `SUP-${i + 1}`,
        name: `Supplier ${i + 1}`,
      })),
    );

  await getDb()
    .insert(storeItems)
    .values([
      { orgId: a.orgId, storeId: a.storeId, itemId: id.heatx1!, sellingPrice: "250", priceIncludesTax: false },
      { orgId: a.orgId, storeId: otherStore.storeId!, itemId: id.heatx1!, sellingPrice: "999" },
    ]);
});

describe("item search", () => {
  it.each([
    ["fevicol heatx 1l", "heatx1"],
    ["Fevicol Heatx NF (1-Liter)", "heatx1"],
    ["heatx 5ltr", "heatx5"],
    ["heatx 500 ml", "heatx500"],
    ["ddl 1 kg", "ddl1"],
    ["fevicol ddl 500gms", "ddl500"],
    ["araldite 36gm", "araldite36"],
    ["birla putty 40", "putty40"],
    ["wall care", "wallcare5"],
    ["signal red 4 lit", "red4"],
    ["phirozi", "phirozi1"],
    ["marine 2kg", "marine2"],
    ["sh 1kg", "sh1"],
    ["primer 1.5l", "primer"],
    ["stainer yelow", "yellow"],
    ["araldit klear", "klear"],
  ])("%s finds %s first", async (query, key) => {
    expect((await names(query))[0]).toBe(itemName(key));
  });

  it("works while a word is still being typed", async () => {
    expect((await names("hea")).slice(0, 4).every((name) => name.includes("HeatX"))).toBe(true);
    expect(await names("fevi")).toContain("Fevicol Marine NF 2 KG");
    expect(await names("birla put")).toEqual(expect.arrayContaining([itemName("putty40"), itemName("wallcare5")]));
    expect((await names("fevicol heatx 1"))[0]).toBe(itemName("heatx1"));
    expect(await names("unit")).toHaveLength(3);
  });

  it("finds a misspelled single word", async () => {
    const results = await names("fevicol");
    // "Fevocol" is only a typo away; correctly spelled names come first.
    expect(results).toContain(itemName("heatx1"));
    expect(results.indexOf(itemName("marine2"))).toBeLessThan(results.indexOf(itemName("heatx1")));
    expect(results).not.toContain(itemName("araldite36"));
  });

  it("returns nothing for an empty or unknown query", async () => {
    for (const query of ["", "   ", "()-", "zzqx"]) expect(await searchItems(store, query)).toEqual([]);
  });

  it("ranks exact SKU, then the supplier's exact alias, then similar names", async () => {
    await addAlias(store, { itemId: id.hinge!, alias: "HX-1", supplierId: SUPPLIER_A });
    const results = await searchItems(store, "hx-1", { supplierId: SUPPLIER_A });
    expect(results.map((r) => r.id).slice(0, 3)).toEqual([id.heatx20, id.hinge, id.roller]);
    expect(results[1]!.matchedAlias).toBe("HX-1");
    expect(results[2]!.matchedAlias).toBeNull();

    // Partly typed SKU.
    expect((await names("itm-000001"))[0]).toBe(itemName("heatx500"));
    expect((await names("ITM-00000")).length).toBeGreaterThan(5);
  });

  it("returns this store's price, unit, brand and GST", async () => {
    const [main] = await searchItems(store, "heatx 1l");
    expect(main).toMatchObject({
      id: id.heatx1,
      sellingPrice: "250.000000",
      priceIncludesTax: false,
      brandName: "Fevicol",
      baseUnitCode: "PCS",
      gstRate: "18.00",
      matchedAlias: null,
    });
    expect((await searchItems(otherStore, "heatx 1l"))[0]!.sellingPrice).toBe("999.000000");
    expect((await searchItems(store, "heatx 5l"))[0]).toMatchObject({ sellingPrice: null, priceIncludesTax: true });
    // An organization-level context has no store price.
    expect((await searchItems(a.ctx, "heatx 1l"))[0]!.sellingPrice).toBeNull();
  });

  it("hides inactive items unless asked; findItemIds includes them", async () => {
    expect(await names("sh old pack")).not.toContain(itemName("shOld"));
    expect((await names("sh old pack", { includeInactive: true }))[0]).toBe(itemName("shOld"));
    expect((await findItemIds(store, "sh old pack", 5))[0]).toBe(id.shOld);
  });

  it("respects the limit and works inside a transaction", async () => {
    expect(await findItemIds(store, "fevicol", 3)).toHaveLength(3);
    const inTx = await withTransaction(store, (tx) => findItemIds({ db: tx, orgId: a.orgId }, "heatx 1l", 1));
    expect(inTx).toEqual([id.heatx1]);
  });
});

describe("aliases", () => {
  it("searches by alias and ignores the organization's noise words", async () => {
    await setSetting(
      { db: getDb(), orgId: a.orgId, storeId: null },
      "catalog.alias_noise_words",
      ["pidilite"],
      a.owner.userId,
    );
    await addAlias(store, { itemId: id.sr998!, alias: "  Pidilite   Contact Adhesive ", source: "import" });
    const [alias] = await listItemAliases(store, id.sr998!);
    expect(alias).toMatchObject({ alias: "Pidilite Contact Adhesive", supplierId: null, source: "import" });

    for (const query of ["contact adhesive", "pidilite contact adh"]) {
      expect((await searchItems(store, query))[0]).toMatchObject({
        id: id.sr998,
        matchedAlias: "Pidilite Contact Adhesive",
      });
    }
    await expect(addAlias(store, { itemId: id.sr998!, alias: "Pidilite!" })).rejects.toMatchObject({
      code: "VALIDATION",
    });
  });

  it("explains duplicates, and accepts a repeated purchase name", async () => {
    const input = { itemId: id.ddl1!, alias: "Fevicol DDl 1 Kg", supplierId: SUPPLIER_A };
    const first = await addAlias(store, input);
    expect(first.created).toBe(true);

    // Same spelling after normalization.
    await expect(addAlias(store, { ...input, alias: "fevicol ddl (1-KG)" })).rejects.toMatchObject({
      code: "CONFLICT",
      message: expect.stringContaining("already has the alias"),
    });
    await expect(addAlias(store, { ...input, itemId: id.ddl500! })).rejects.toMatchObject({
      code: "CONFLICT",
      message: `"Fevicol DDl 1 Kg" is already an alias of "${itemName("ddl1")}".`,
    });
    // A purchase repeats it inside its own transaction, which stays usable.
    await withTransaction(store, async (tx) => {
      const ctx = { ...store, db: tx };
      expect(await addAlias(ctx, { ...input, source: "purchase" })).toEqual({ id: first.id, created: false });
      await expect(addAlias(ctx, { ...input, itemId: id.ddl500!, source: "purchase" })).rejects.toMatchObject({
        code: "CONFLICT",
      });
      await addAlias(ctx, { itemId: id.ddl1!, alias: "DDL one kilo pack", supplierId: SUPPLIER_A, source: "purchase" });
    });
    expect(await listItemAliases(store, id.ddl1!)).toHaveLength(2);
    // Global and supplier names are separate.
    expect((await addAlias(store, { itemId: id.ddl500!, alias: input.alias })).created).toBe(true);
  });

  it("resolves a supplier's name before a global one, and lists candidates when ambiguous", async () => {
    await addAlias(store, { itemId: id.putty40!, alias: "Wall Putty", supplierId: SUPPLIER_A });
    await addAlias(store, { itemId: id.wallcare5!, alias: "Wall Putty", supplierId: SUPPLIER_B });
    await addAlias(store, { itemId: id.cement1!, alias: "Wall Putty" });

    const forA = await resolveItemByAlias(store, "WALL-PUTTY", { supplierId: SUPPLIER_A });
    expect(forA.match?.id).toBe(id.putty40);
    expect(forA.match?.matchedAlias).toBe("Wall Putty");
    expect(forA.candidates.map((c) => c.id)).toEqual([id.putty40, id.cement1, id.wallcare5]);
    expect((await resolveItemByAlias(store, "wall putty", { supplierId: SUPPLIER_B })).match?.id).toBe(id.wallcare5);
    // Without a supplier: the latest supplier alias wins over the global one.
    const unknownSupplier = await resolveItemByAlias(store, "wall putty");
    expect(unknownSupplier.match?.id).toBe(id.wallcare5);
    expect(unknownSupplier.candidates).toHaveLength(3);
    // A third supplier gets the organization's name.
    expect((await resolveItemByAlias(store, "wall putty", { supplierId: newId() })).match?.id).toBe(id.cement1);
    // The same order in search.
    expect((await searchItems(store, "wall putty", { supplierId: SUPPLIER_A }))[0]!.id).toBe(id.putty40);
    expect((await searchItems(store, "wall putty"))[0]!.id).toBe(id.wallcare5);
  });

  it("matches an exact item name, and only suggests otherwise", async () => {
    const byName = await resolveItemByAlias(store, "Araldite Standard 36 GM");
    expect(byName.match?.id).toBe(id.araldite36);
    expect(byName.candidates).toHaveLength(1);

    const fuzzy = await resolveItemByAlias(store, "Araldite Standrd 36gm");
    expect(fuzzy.match).toBeNull();
    expect(fuzzy.candidates[0]!.id).toBe(id.araldite36);
    expect(await resolveItemByAlias(store, "pidilite")).toEqual({ match: null, candidates: [] });
    // Inactive items never resolve.
    expect((await resolveItemByAlias(store, itemName("shOld"))).match).toBeNull();
  });

  it("removes an alias and audits both changes", async () => {
    const { id: aliasId } = await addAlias(store, { itemId: id.brush!, alias: "Kuchi 4" });
    await expect(removeAlias(store, { itemId: id.hinge!, id: aliasId })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await removeAlias(store, { itemId: id.brush!, id: aliasId });
    expect(await listItemAliases(store, id.brush!)).toEqual([]);
    await expect(removeAlias(store, { itemId: id.brush!, id: aliasId })).rejects.toMatchObject({ code: "NOT_FOUND" });

    const audit = await getDb().select().from(auditLogs).where(eq(auditLogs.entityId, aliasId));
    expect(audit.map((row) => row.action).sort()).toEqual(["item_alias.create", "item_alias.delete"]);
    expect(audit.every((row) => row.orgId === a.orgId && row.actorUserId === a.owner.userId)).toBe(true);
  });
});

describe("tenant isolation", () => {
  it("never reads or writes another organization's items or aliases", async () => {
    const { id: aliasId } = await addAlias(store, { itemId: id.klear!, alias: "Alpha Secret Name" });

    expect(await names("fevicol heatx 1l", { includeInactive: true }, storeB)).toEqual(["Fevicol HeatX NF 1 L Beta"]);
    expect(await names("HX-1", undefined, storeB)).toEqual(["Fevicol HeatX NF 1 L Beta"]);
    for (const query of ["alpha secret name", "araldite", "ITM-000001"]) {
      expect(await searchItems(storeB, query)).toEqual([]);
      expect(await findItemIds(storeB, query, 10)).toEqual([]);
    }
    expect(await resolveItemByAlias(storeB, "alpha secret name")).toEqual({ match: null, candidates: [] });
    expect(await listItemAliases(storeB, id.klear!)).toEqual([]);
    await expect(addAlias(storeB, { itemId: id.klear!, alias: "Hijack" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(removeAlias(storeB, { itemId: id.klear!, id: aliasId })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(addAlias(storeB, { itemId: id.betaHeatx!, alias: "B", supplierId: SUPPLIER_A })).rejects.toMatchObject(
      {
        code: "NOT_FOUND",
      },
    );
    expect(await listItemAliases(store, id.klear!)).toHaveLength(1);
    // Each organization has its own names.
    expect((await addAlias(storeB, { itemId: id.betaHeatx!, alias: "Alpha Secret Name" })).created).toBe(true);
    expect(await findItemIds(store, "heatx beta", 10)).not.toContain(id.betaHeatx);
  });
});

describe("noise words", () => {
  it("rebuilds search text and aliases when the preference changes", async () => {
    await addAlias(storeB, { itemId: id.betaHeatx!, alias: "Beta Special Glue" });
    await updatePreferences(storeB, {
      storeId: null,
      values: [{ key: "catalog.alias_noise_words", value: ["beta", "special"] }],
    });

    expect((await listItemAliases(storeB, id.betaHeatx!)).map((r) => r.alias)).toContain("Beta Special Glue");
    expect((await resolveItemByAlias(storeB, "special glue")).match?.id).toBe(id.betaHeatx);
    const [item] = await getDb().select().from(items).where(eq(items.id, id.betaHeatx!));
    expect(item!.searchText).toBe("fevicol heatx nf 1 l");
  });
});

describe("actions", () => {
  it("lets a cashier search but not change aliases", async () => {
    const cashier = await createMember(a.ctx, memberInput("cashier@example.com", "cashier", [a.storeId]));
    current.userId = cashier.userId;
    const tenant = { orgSlug: a.orgSlug, storeCode: "main" };

    const found = await searchItemsAction(tenant, { query: "heatx 1l", limit: 1 });
    expect(found).toMatchObject({ ok: true, data: [{ id: id.heatx1, sellingPrice: "250.000000" }] });
    expect(await addAliasAction(tenant, { itemId: id.heatx1!, alias: "Nope" })).toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
    expect(await searchItemsAction({ orgSlug: b.orgSlug, storeCode: "main" }, { query: "heatx" })).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });

    current.userId = a.owner.userId;
    const added = await addAliasAction({ orgSlug: a.orgSlug }, { itemId: id.heatx1!, alias: "Heat proof 1L" });
    expect(added.ok).toBe(true);
    const aliasId = added.ok ? added.data.id : "";
    expect(await removeAliasAction({ orgSlug: a.orgSlug }, { itemId: id.heatx1!, id: aliasId })).toMatchObject({
      ok: true,
    });
    expect(await addAliasAction({ orgSlug: a.orgSlug }, { itemId: id.heatx1!, alias: " " })).toMatchObject({
      ok: false,
      error: { code: "VALIDATION" },
    });
  });
});

describe("performance", () => {
  it("answers in under 300 ms with a few thousand items", async () => {
    const colours = ["Red", "Blue", "Green", "Yellow", "White", "Black", "Grey", "Ivory", "Teak", "Rose"];
    const lines = ["Exterior Emulsion", "Interior Emulsion", "Enamel", "Wall Primer", "Wood Stain", "Distemper"];
    const sizes = ["500 ml", "1 L", "4 L", "10 L", "20 L"];
    const bulk = Array.from({ length: 4000 }, (_, i) => {
      const name = `Asian ${lines[i % lines.length]} ${colours[(i >> 3) % colours.length]} N${i} ${sizes[i % sizes.length]}`;
      return { id: newId(), orgId: a.orgId, name, sku: `BULK-${i}`, searchText: itemSearchText({ name }) };
    });
    for (let i = 0; i < bulk.length; i += 1000) {
      const chunk = bulk.slice(i, i + 1000);
      await getDb()
        .insert(items)
        .values(chunk.map((item) => ({ ...item, baseUnitId: unitId, gstRate: "18" })));
      await getDb()
        .insert(itemAliases)
        .values(
          chunk.map((item) => ({
            orgId: a.orgId,
            itemId: item.id,
            alias: `Supplier code ${item.sku}`,
            aliasNormalized: `supplier code ${item.sku.toLowerCase()}`,
          })),
        );
    }

    const queries = ["fevicol heatx 1l", "asian enamel red", "emul", "n1234", "1 l", "sh", "BULK-3999"];
    await searchItems(store, "warm up");
    for (const query of queries) {
      const started = performance.now();
      const results = await searchItems(store, query, { supplierId: SUPPLIER_A });
      const elapsed = performance.now() - started;
      expect(results.length, query).toBeGreaterThan(0);
      expect(elapsed, `${query}: ${Math.round(elapsed)} ms`).toBeLessThan(300);
    }
    expect((await names("fevicol heatx 1l"))[0]).toBe(itemName("heatx1"));
  });
});
