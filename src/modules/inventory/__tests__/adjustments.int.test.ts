// Stock adjustments and opening stock through the services and actions, on a real database.
import { and, eq, isNull } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { listEntityAudit } from "@/core/audit/queries";
import type { AuthSession } from "@/core/auth/provider";
import type { RequestContext } from "@/core/context";
import { buildRequestContext } from "@/core/context/tenant";
import { todayInStore } from "@/core/dates";
import { getDb } from "@/core/db";
import { newId } from "@/core/ids";
import { dayClosings } from "@/core/period-lock/schema";
import { setSetting } from "@/core/settings";
import { assertLedgerInvariants } from "../../../../tests/helpers/ledger-invariants";
import { truncateRsl } from "../../../../tests/integration/test-db";
import { units } from "../../catalog/schema";
import { createItem, saveUnitConversion } from "../../catalog/service/items";
import { itemCreateSchema, unitConversionSchema } from "../../catalog/validators";
import { createMember, createStore } from "../../tenancy/service";
import { createSuperAdmin, memberInput, setupOrg, storeInput, userContext } from "../../tenancy/__tests__/fixtures";
import {
  cancelAdjustmentAction,
  deleteAdjustmentAction,
  getItemUnitOptionsAction,
  postAdjustmentAction,
  postOpeningStockAction,
  saveAdjustmentAction,
} from "../adjustment-actions";
import { getAdjustment, listAdjustments } from "../queries/adjustments";
import { getStockOnHand } from "../queries/balances";
import { listDocumentMovements } from "../queries/movements";
import { stockAdjustments, stockMovements } from "../schema";
import {
  cancelAdjustment,
  createAdjustment,
  deleteAdjustment,
  postAdjustment,
  updateAdjustment,
} from "../service/adjustments";
import { adjustmentSchema } from "../validators";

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

let ctx: RequestContext;
let secondStore: RequestContext;
let other: RequestContext;
let cashier: RequestContext;
let viewer: RequestContext;
let pcs: string;
let box: string;
let today: string;
let year: string;

async function storeContext(orgSlug: string, userId: string, code = "main") {
  const context = await buildRequestContext(userContext(userId), orgSlug, code);
  if (!context) throw new Error("no access");
  return context;
}

async function newItem(context: RequestContext = ctx, extra: Record<string, unknown> = {}) {
  const input = itemCreateSchema.parse({ name: `Item ${newId()}`, baseUnitId: pcs, trackStock: true, ...extra });
  return (await createItem(context, input)).itemId;
}

type Line = { itemId: string; direction?: "in" | "out"; qty: string; unitId?: string; unitCost?: string };

const input = (lines: Line[], extra: Record<string, unknown> = {}) =>
  adjustmentSchema.parse({
    adjustmentDate: today,
    reason: "correction",
    ...extra,
    lines: lines.map((line) => ({ direction: "in", unitId: pcs, ...line })),
  });

const opening = (lines: Line[], extra: Record<string, unknown> = {}) => input(lines, { reason: "opening", ...extra });

async function posted(lines: Line[], extra: Record<string, unknown> = {}, context = ctx) {
  const draft = await createAdjustment(context, input(lines, extra));
  return postAdjustment(context, draft);
}

const onHand = async (itemId: string, context = ctx) => (await getStockOnHand(context, [itemId])).get(itemId);

const movements = (docId: string) => getDb().select().from(stockMovements).where(eq(stockMovements.docId, docId));

async function setPolicy(value: "block" | "warn" | "allow" | undefined) {
  await setSetting(
    { db: getDb(), orgId: ctx.orgId, storeId: ctx.storeId },
    "inventory.negative_stock_policy",
    value,
    ctx.userId,
  );
}

beforeAll(async () => {
  await truncateRsl();
  const admin = await createSuperAdmin();
  const a = await setupOrg(admin, "Alpha Paints", "owner-a@example.com", { stores: 2 });
  const b = await setupOrg(admin, "Beta Hardware", "owner-b@example.com");
  await createStore(a.ctx, storeInput("two"));
  ctx = await storeContext(a.orgSlug, a.owner.userId);
  secondStore = await storeContext(a.orgSlug, a.owner.userId, "two");
  other = await storeContext(b.orgSlug, b.owner.userId);
  const staff = await createMember(a.ctx, memberInput("cashier-a@example.com", "cashier", [a.storeId]));
  cashier = await storeContext(a.orgSlug, staff.userId);
  const reader = await createMember(a.ctx, memberInput("viewer-a@example.com", "viewer"));
  viewer = await storeContext(a.orgSlug, reader.userId);

  const system = await getDb().select().from(units).where(isNull(units.orgId));
  pcs = system.find((u) => u.code === "PCS")!.id;
  box = system.find((u) => u.code === "BOX")!.id;
  today = todayInStore(ctx);
  year = today.slice(5, 7) >= "04" ? today.slice(2, 4) : String(Number(today.slice(2, 4)) - 1);
});

describe("draft, post and cancel", () => {
  it("saves a draft without stock effect, then posts it with a number, and cancels it", async () => {
    const item = await newItem();
    await posted([{ itemId: item, qty: "10", unitCost: "50" }], { reason: "found" });

    const draft = await createAdjustment(
      ctx,
      input([{ itemId: item, direction: "out", qty: "3", unitCost: "999" }], { reason: "damage", notes: "Leaked" }),
    );
    expect(draft.version).toBe(1);
    expect(await movements(draft.id)).toEqual([]);
    const saved = await getAdjustment(ctx, draft.id);
    // An entered cost is ignored on an outward line.
    expect(saved).toMatchObject({ status: "draft", docNumber: null, lines: [{ unitCost: null, baseQty: "3.000" }] });

    const result = await postAdjustment(ctx, draft);
    expect(result.number).toMatch(new RegExp(`^MN/ADJ/${year}-\\d{2}/00002$`));
    expect(await movements(draft.id)).toMatchObject([
      { movementType: "adjustment_out", qtyOut: "3.000", unitCost: "50.000000", docType: "stock_adjustment" },
    ]);
    expect(await onHand(item)).toMatchObject({ qtyOnHand: "7.000", avgCost: "50.000000" });
    expect((await getAdjustment(ctx, draft.id))!.status).toBe("posted");

    // Posted documents are immutable.
    await expect(postAdjustment(ctx, result)).rejects.toMatchObject({ code: "INVALID_STATE" });
    await expect(updateAdjustment(ctx, { ...input([{ itemId: item, qty: "1" }]), ...result })).rejects.toMatchObject({
      code: "INVALID_STATE",
    });
    await expect(deleteAdjustment(ctx, result)).rejects.toMatchObject({ code: "INVALID_STATE" });

    await cancelAdjustment(ctx, { ...result, reason: "Wrong item" });
    expect(await getAdjustment(ctx, draft.id)).toMatchObject({
      status: "cancelled",
      cancelReason: "Wrong item",
      docNumber: result.number,
    });
    expect(await onHand(item)).toMatchObject({ qtyOnHand: "10.000" });
    expect(await movements(draft.id)).toHaveLength(2);
    await expect(
      cancelAdjustment(ctx, { id: draft.id, version: result.version + 1, reason: "Again" }),
    ).rejects.toMatchObject({ code: "INVALID_STATE" });

    const history = await listEntityAudit(ctx, "stock_adjustment", draft.id);
    expect(history.map((e) => e.action)).toEqual([
      "stock_adjustment.cancel",
      "stock_adjustment.post",
      "stock_adjustment.create",
    ]);
    expect(history[1]).toMatchObject({ actorName: "Owner", summary: `Posted stock adjustment ${result.number}` });
    expect(await listEntityAudit(cashier, "stock_adjustment", draft.id)).toEqual([]);
    await assertLedgerInvariants(ctx.storeId!);
  });

  it("updates a draft with optimistic locking and deletes it", async () => {
    const item = await newItem();
    const draft = await createAdjustment(ctx, input([{ itemId: item, qty: "1", unitCost: "5" }]));
    const updated = await updateAdjustment(ctx, {
      ...input([{ itemId: item, qty: "2", unitCost: "6" }]),
      ...draft,
    });
    expect(updated).toEqual({ id: draft.id, version: 2 });
    expect((await getAdjustment(ctx, draft.id))!.lines).toMatchObject([{ qty: "2.000", unitCost: "6.000000" }]);

    await expect(updateAdjustment(ctx, { ...input([{ itemId: item, qty: "3" }]), ...draft })).rejects.toMatchObject({
      code: "CONFLICT",
    });
    await expect(postAdjustment(ctx, draft)).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(deleteAdjustment(ctx, draft)).rejects.toMatchObject({ code: "CONFLICT" });

    await deleteAdjustment(ctx, updated);
    expect(await getAdjustment(ctx, draft.id)).toBeNull();
  });

  it("converts units on the server and rejects units and items that do not fit", async () => {
    const item = await newItem();
    await saveUnitConversion(
      ctx,
      unitConversionSchema.parse({
        itemId: item,
        unitId: box,
        factorToBase: "12",
        isPurchaseDefault: false,
        isSaleDefault: false,
      }),
    );
    const result = await posted([{ itemId: item, qty: "2.5", unitId: box, unitCost: "4" }]);
    expect((await getAdjustment(ctx, result.id))!.lines).toMatchObject([
      { unitCode: "BOX", baseUnitCode: "PCS", conversionFactor: "12.000000", baseQty: "30.000" },
    ]);
    expect(await onHand(item)).toMatchObject({ qtyOnHand: "30.000", stockValue: "120.00" });

    const plain = await newItem();
    await expect(createAdjustment(ctx, input([{ itemId: plain, qty: "1", unitId: box }]))).rejects.toMatchObject({
      code: "VALIDATION",
    });
    const service = await newItem(ctx, { trackStock: false });
    await expect(createAdjustment(ctx, input([{ itemId: service, qty: "1" }]))).rejects.toMatchObject({
      code: "VALIDATION",
    });
    const theirs = await newItem(other);
    await expect(createAdjustment(ctx, input([{ itemId: theirs, qty: "1" }]))).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("needs a cost when an item has no average yet", async () => {
    const item = await newItem();
    const draft = await createAdjustment(ctx, input([{ itemId: item, qty: "1" }]));
    await expect(postAdjustment(ctx, draft)).rejects.toMatchObject({ code: "VALIDATION" });
    // Nothing was written, and the number was not used up.
    expect(await getAdjustment(ctx, draft.id)).toMatchObject({ status: "draft", docNumber: null });
  });
});

describe("opening stock", () => {
  it("averages the entered costs and numbers opening documents separately", async () => {
    const item = await newItem();
    const first = await createAdjustment(ctx, opening([{ itemId: item, qty: "10", unitCost: "100" }]));
    expect((await postAdjustment(ctx, first)).number).toMatch(/^MN\/OS\/\d{2}-\d{2}\/00001$/);
    const second = await createAdjustment(ctx, opening([{ itemId: item, qty: "10", unitCost: "200" }]));
    expect((await postAdjustment(ctx, second)).number).toMatch(/\/OS\/.*\/00002$/);
    expect(await onHand(item)).toMatchObject({ qtyOnHand: "20.000", avgCost: "150.000000", stockValue: "3000.00" });
    expect(await movements(second.id)).toMatchObject([{ movementType: "opening", docType: "opening_stock" }]);
  });

  it("requires a cost and only adds", () => {
    const itemId = newId();
    expect(() => opening([{ itemId, qty: "1" }])).toThrow();
    expect(() => opening([{ itemId, qty: "1", unitCost: "1", direction: "out" }])).toThrow();
  });

  it("saves and posts in one step, leaving nothing behind when posting fails", async () => {
    current.userId = ctx.userId;
    const tenant = { orgSlug: ctx.orgSlug, storeCode: "main" };
    const item = await newItem();
    const values = {
      adjustmentDate: today,
      reason: "opening" as const,
      lines: [{ itemId: item, direction: "in" as const, qty: "4", unitId: pcs, unitCost: "25" }],
    };
    const result = await postOpeningStockAction(tenant, values);
    expect(result).toMatchObject({ ok: true, data: { number: expect.stringContaining("/OS/") } });
    expect(await onHand(item)).toMatchObject({ qtyOnHand: "4.000" });

    const closed = "2026-04-02";
    await getDb()
      .insert(dayClosings)
      .values({ orgId: ctx.orgId, storeId: ctx.storeId!, businessDate: closed, status: "closed" });
    const count = async () => (await getDb().select().from(stockAdjustments)).length;
    const before = await count();
    expect(await postOpeningStockAction(tenant, { ...values, adjustmentDate: closed })).toMatchObject({
      ok: false,
      error: { code: "PERIOD_LOCKED" },
    });
    expect(await count()).toBe(before);
    expect(await postOpeningStockAction(tenant, { ...values, reason: "found" })).toMatchObject({
      ok: false,
      error: { code: "VALIDATION" },
    });
  });
});

describe("period lock", () => {
  it("blocks posting and cancelling on a closed day", async () => {
    const item = await newItem();
    const date = "2026-05-05";
    const result = await posted([{ itemId: item, qty: "1", unitCost: "1" }], { adjustmentDate: date });
    const draft = await createAdjustment(ctx, input([{ itemId: item, qty: "1" }], { adjustmentDate: date }));
    await getDb()
      .update(dayClosings)
      .set({ status: "closed" })
      .where(and(eq(dayClosings.storeId, ctx.storeId!), eq(dayClosings.businessDate, date)));
    await expect(postAdjustment(ctx, draft)).rejects.toMatchObject({ code: "PERIOD_LOCKED" });
    await expect(cancelAdjustment(ctx, { ...result, reason: "x" })).rejects.toMatchObject({ code: "PERIOD_LOCKED" });
    expect(await onHand(item)).toMatchObject({ qtyOnHand: "1.000" });
  });

  it("rejects a date too far ahead", async () => {
    const item = await newItem();
    await expect(
      createAdjustment(ctx, input([{ itemId: item, qty: "1" }], { adjustmentDate: "2999-01-01" })),
    ).rejects.toMatchObject({ code: "VALIDATION" });
  });
});

describe("negative stock", () => {
  it("warns, posts after confirmation, and warns again when a cancellation would go below zero", async () => {
    await setPolicy(undefined);
    current.userId = ctx.userId;
    const tenant = { orgSlug: ctx.orgSlug, storeCode: "main" };
    const item = await newItem();
    const added = await posted([{ itemId: item, qty: "2", unitCost: "10" }]);

    const draft = await createAdjustment(ctx, input([{ itemId: item, direction: "out", qty: "3" }]));
    expect(await postAdjustmentAction(tenant, draft)).toMatchObject({
      ok: false,
      error: {
        code: "INSUFFICIENT_STOCK",
        details: { canConfirm: true, items: [{ itemId: item, available: "2", requested: "3" }] },
      },
    });
    expect(await postAdjustmentAction(tenant, { ...draft, confirmNegative: true })).toMatchObject({ ok: true });
    expect(await onHand(item)).toMatchObject({ qtyOnHand: "-1.000" });

    // Removing the 2 added units now goes further below zero.
    expect(await cancelAdjustmentAction(tenant, { ...added, reason: "Mistake" })).toMatchObject({
      ok: false,
      error: { code: "INSUFFICIENT_STOCK" },
    });
    expect((await getAdjustment(ctx, added.id))!.status).toBe("posted");
    expect(await cancelAdjustmentAction(tenant, { ...added, reason: "Mistake", confirmNegative: true })).toMatchObject({
      ok: true,
    });
    expect(await onHand(item)).toMatchObject({ qtyOnHand: "-3.000" });
    await assertLedgerInvariants(ctx.storeId!);
  });

  it("block rejects the post", async () => {
    await setPolicy("block");
    const item = await newItem();
    const draft = await createAdjustment(ctx, input([{ itemId: item, direction: "out", qty: "1" }]));
    await expect(postAdjustment(ctx, { ...draft, confirmNegative: true })).rejects.toMatchObject({
      code: "INSUFFICIENT_STOCK",
      details: { canConfirm: false },
    });
    await setPolicy(undefined);
  });
});

describe("parallel requests", () => {
  it("lets exactly one of two parallel posts of a draft succeed", async () => {
    const item = await newItem();
    const draft = await createAdjustment(ctx, input([{ itemId: item, qty: "2", unitCost: "5" }]));
    const results = await Promise.allSettled([postAdjustment(ctx, draft), postAdjustment(ctx, draft)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await onHand(item))!.qtyOnHand).toBe("2.000");
  });
});

describe("tenant and store isolation", () => {
  it("hides and refuses another store's and organization's documents", async () => {
    const item = await newItem();
    const draft = await createAdjustment(ctx, input([{ itemId: item, qty: "1", unitCost: "1" }]));
    for (const outsider of [secondStore, other]) {
      expect(await getAdjustment(outsider, draft.id)).toBeNull();
      expect((await listAdjustments(outsider)).rows.map((r) => r.id)).not.toContain(draft.id);
      await expect(postAdjustment(outsider, draft)).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(deleteAdjustment(outsider, draft)).rejects.toMatchObject({ code: "NOT_FOUND" });
      expect(await listEntityAudit(outsider, "stock_adjustment", draft.id)).toEqual([]);
    }
    const result = await postAdjustment(ctx, draft);
    await expect(cancelAdjustment(other, { ...result, reason: "x" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await listDocumentMovements(secondStore, "stock_adjustment", draft.id)).toEqual([]);
    expect(await onHand(item, secondStore)).toBeUndefined();
  });

  it("keeps internal documents out of the authorized view, and the consolidated view read-only", async () => {
    const item = await newItem();
    const internal = { ...ctx, entryView: "internal" as const };
    const result = await posted([{ itemId: item, qty: "1", unitCost: "7" }], {}, internal);
    expect((await movements(result.id))[0]!.entryVisibility).toBe("internal");
    expect(await getAdjustment(ctx, result.id)).toBeNull();
    expect((await listAdjustments(ctx)).rows.map((r) => r.id)).not.toContain(result.id);
    expect(await listEntityAudit(ctx, "stock_adjustment", result.id)).toEqual([]);
    await expect(cancelAdjustment(ctx, { ...result, reason: "x" })).rejects.toMatchObject({ code: "NOT_FOUND" });

    const all = { ...ctx, entryView: "consolidated" as const };
    expect(await getAdjustment(all, result.id)).toMatchObject({ entryVisibility: "internal" });
    await expect(createAdjustment(all, input([{ itemId: item, qty: "1" }]))).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(cancelAdjustment(all, { ...result, reason: "x" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("permissions", () => {
  it("lets readers view without costs but not write", async () => {
    const item = await newItem();
    const result = await posted([{ itemId: item, qty: "1", unitCost: "42" }]);
    expect((await getAdjustment(cashier, result.id))!.lines[0]!.unitCost).toBeNull();
    expect((await getAdjustment(viewer, result.id))!.lines[0]!.unitCost).toBe("42.000000");

    await expect(createAdjustment(viewer, input([{ itemId: item, qty: "1" }]))).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    for (const user of [cashier, viewer]) {
      current.userId = user.userId;
      const tenant = { orgSlug: user.orgSlug, storeCode: "main" };
      const forbidden = { ok: false, error: { code: "FORBIDDEN" } };
      const values = {
        adjustmentDate: today,
        reason: "found" as const,
        lines: [{ itemId: item, direction: "in" as const, qty: "1", unitId: pcs }],
      };
      expect(await saveAdjustmentAction(tenant, values)).toMatchObject(forbidden);
      expect(await postAdjustmentAction(tenant, result)).toMatchObject(forbidden);
      expect(await cancelAdjustmentAction(tenant, { ...result, reason: "x" })).toMatchObject(forbidden);
      expect(await deleteAdjustmentAction(tenant, result)).toMatchObject(forbidden);
    }
  });

  it("returns an item's units only within the organization", async () => {
    current.userId = ctx.userId;
    const tenant = { orgSlug: ctx.orgSlug, storeCode: "main" };
    const item = await newItem();
    expect(await getItemUnitOptionsAction(tenant, { itemId: item })).toEqual({
      ok: true,
      data: [{ unitId: pcs, code: "PCS", factorToBase: "1", isBase: true }],
    });
    expect(await getItemUnitOptionsAction(tenant, { itemId: await newItem(other) })).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
  });
});

describe("listAdjustments", () => {
  it("filters by status, reason, dates and search, and counts the lines", async () => {
    const item = await newItem();
    const draft = await createAdjustment(
      ctx,
      input(
        [
          { itemId: item, qty: "1" },
          { itemId: item, qty: "2" },
        ],
        { reason: "sample", notes: "Counter sample 100%", adjustmentDate: "2026-06-01" },
      ),
    );
    const found = await listAdjustments(ctx, {
      status: "draft",
      reason: "sample",
      from: "2026-06-01",
      to: "2026-06-01",
      search: "100%",
    });
    expect(found).toEqual({ total: 1, rows: [expect.objectContaining({ id: draft.id, lineCount: 2 })] });
    expect((await listAdjustments(ctx, { from: "2026-06-02", to: "2026-06-02" })).total).toBe(0);
  });
});
