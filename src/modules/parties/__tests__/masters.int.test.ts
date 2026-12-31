// Supplier and customer masters: codes, uniqueness, GSTIN, the walk-in customer, credit, permissions and isolation.
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { auditLogs } from "@/core/audit/schema";
import type { AuthSession } from "@/core/auth/provider";
import type { RequestContext, UserContext } from "@/core/context";
import { getDb } from "@/core/db";
import { setEntitlement } from "@/core/entitlements";
import { createMember } from "@/modules/tenancy/service";
import { contextFor, createSuperAdmin, memberInput, setupOrg } from "@/modules/tenancy/__tests__/fixtures";
import { truncateRsl } from "../../../../tests/integration/test-db";
import {
  createCustomerAction,
  quickAddCustomerAction,
  searchCustomersAction,
  setCustomerActiveAction,
  updateWalkInCustomerAction,
} from "../customer-actions";
import { getCustomer, listCustomers, searchCustomers } from "../queries/customers";
import { getSupplier, listSuppliers, searchSuppliers } from "../queries/suppliers";
import { customers, suppliers } from "../schema";
import {
  createCustomer,
  getWalkInCustomer,
  quickAddCustomer,
  setCustomerActive,
  updateCustomer,
  updateWalkInCustomer,
} from "../service/customers";
import { createSupplier, setSupplierActive, updateSupplier } from "../service/suppliers";
import { createSupplierAction, searchSuppliersAction, setSupplierActiveAction } from "../supplier-actions";
import { customerSchema, customerUpdateSchema, supplierSchema, supplierUpdateSchema } from "../validators";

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

const supplier = (name: string, extra: Record<string, unknown> = {}) => supplierSchema.parse({ name, ...extra });
const customer = (name: string, extra: Record<string, unknown> = {}) =>
  customerSchema.parse({ name, customerType: "retail", creditEnabled: false, ...extra });
const supplierUpdate = (id: string, version: number, name: string, extra: Record<string, unknown> = {}) =>
  supplierUpdateSchema.parse({ id, version, name, isActive: true, ...extra });
const customerUpdate = (id: string, version: number, name: string, extra: Record<string, unknown> = {}) =>
  customerUpdateSchema.parse({
    id,
    version,
    name,
    customerType: "retail",
    creditEnabled: false,
    isActive: true,
    ...extra,
  });

const tenantA = () => ({ orgSlug: a.orgSlug });
const auditActions = async (ctx: RequestContext, entityId: string) =>
  (
    await getDb()
      .select({ action: auditLogs.action })
      .from(auditLogs)
      .where(and(eq(auditLogs.orgId, ctx.orgId), eq(auditLogs.entityId, entityId)))
  )
    .map((row) => row.action)
    .sort();

beforeAll(async () => {
  await truncateRsl();
  admin = await createSuperAdmin();
  a = await setupOrg(admin, "Alpha Paints", "owner-a@example.com");
  b = await setupOrg(admin, "Beta Hardware", "owner-b@example.com");
  const member = async (email: string, role: string, storeIds: string[] = []) =>
    (await createMember(a.ctx, memberInput(email, role, storeIds))).userId;
  manager = await member("manager@example.com", "manager");
  cashier = await member("cashier@example.com", "cashier", [a.storeId]);
  viewer = await member("viewer@example.com", "viewer");
});

describe("codes and unique names", () => {
  it("numbers suppliers and customers per organization, also when created concurrently", async () => {
    const created = await Promise.all(
      ["One", "Two", "Three", "Four", "Five"].map((name) => createSupplier(a.ctx, supplier(`Supplier ${name}`))),
    );
    expect(created.map((s) => s.code).sort()).toEqual(["SUP-0001", "SUP-0002", "SUP-0003", "SUP-0004", "SUP-0005"]);
    expect((await createSupplier(b.ctx, supplier("Supplier One"))).code).toBe("SUP-0001");

    const named = await Promise.all(["C1", "C2", "C3"].map((name) => createCustomer(a.ctx, customer(name))));
    expect(named.map((c) => c.code).sort()).toEqual(["CUS-0001", "CUS-0002", "CUS-0003"]);
    expect((await createCustomer(b.ctx, customer("C1"))).code).toBe("CUS-0001");
  });

  it("rejects a supplier name that differs only in case", async () => {
    await createSupplier(a.ctx, supplier("Asian Paints"));
    await expect(createSupplier(a.ctx, supplier("ASIAN paints"))).rejects.toMatchObject({
      code: "CONFLICT",
      message: "A supplier with this name already exists.",
    });
    await expect(createSupplier(b.ctx, supplier("Asian Paints"))).resolves.toBeTruthy();
  });

  it("keeps customer phone numbers unique, however they are spaced; blank phones are free", async () => {
    const first = await createCustomer(a.ctx, customer("Ravi", { phone: "98765 43210" }));
    expect((await getCustomer(a.ctx, first.id))?.phone).toBe("9876543210");
    await expect(quickAddCustomer(a.ctx, { name: "Other", phone: "98765-43210" })).rejects.toMatchObject({
      code: "CONFLICT",
      message: "A customer with this phone number already exists.",
    });
    await expect(createCustomer(b.ctx, customer("Ravi", { phone: "9876543210" }))).resolves.toBeTruthy();
    await createCustomer(a.ctx, customer("No phone 1"));
    await createCustomer(a.ctx, customer("No phone 2"));
  });

  it("fills the state from the GSTIN and stores it", async () => {
    const gstin = "27aapfu0939f1zv";
    const { id } = await createSupplier(a.ctx, supplier("Maharashtra Traders", { gstin }));
    expect(await getSupplier(a.ctx, id)).toMatchObject({ gstin: "27AAPFU0939F1ZV", stateCode: "27" });
    expect(() => supplier("Wrong", { gstin, stateCode: "29" })).toThrow("State does not match the GSTIN");
    expect(() => customer("Wrong", { gstin: "99AAPFU0939F1ZV" })).toThrow("Enter a valid 15-character GSTIN");
  });
});

describe("updates", () => {
  it("rejects a stale version and audits changes and activation", async () => {
    const { id } = await createSupplier(a.ctx, supplier("Berger"));
    expect(await updateSupplier(a.ctx, supplierUpdate(id, 1, "Berger Paints", { paymentTermsDays: "30" }))).toEqual({
      version: 2,
    });
    await expect(updateSupplier(a.ctx, supplierUpdate(id, 1, "Stale"))).rejects.toMatchObject({ code: "CONFLICT" });
    await setSupplierActive(a.ctx, { id, isActive: false });
    await setSupplierActive(a.ctx, { id, isActive: false });
    expect(await getSupplier(a.ctx, id)).toMatchObject({ name: "Berger Paints", isActive: false, version: 3 });
    expect((await searchSuppliers(a.ctx, "berger")).length).toBe(0);
    expect(await auditActions(a.ctx, id)).toEqual(["supplier.create", "supplier.deactivate", "supplier.update"]);

    const c = await createCustomer(a.ctx, customer("Suresh"));
    await updateCustomer(a.ctx, customerUpdate(c.id, 1, "Suresh K", { customerType: "painter" }));
    await expect(updateCustomer(a.ctx, customerUpdate(c.id, 1, "Stale"))).rejects.toMatchObject({ code: "CONFLICT" });
    await setCustomerActive(a.ctx, { id: c.id, isActive: false });
    expect(await getCustomer(a.ctx, c.id)).toMatchObject({ customerType: "painter", isActive: false, version: 3 });
  });

  it("lists with search by name and phone, status filter and pages", async () => {
    await createCustomer(a.ctx, customer("Zed Contractor", { phone: "+91 90000 00001" }));
    expect((await listCustomers(a.ctx, { search: "zed" })).total).toBe(1);
    expect((await listCustomers(a.ctx, { search: "90000-00001" })).total).toBe(1);
    expect((await listCustomers(a.ctx, { status: "inactive" })).rows.map((c) => c.name)).toEqual(["Suresh K"]);
    const page = await listSuppliers(a.ctx, { sort: { id: "code", desc: false }, page: 2, pageSize: 3 });
    expect(page.rows.map((s) => s.code)).toEqual(["SUP-0004", "SUP-0005", "SUP-0006"]);
    expect((await searchSuppliers(a.ctx, "paints"))[0]?.name).toBe("Asian Paints");
  });
});

describe("walk-in customer", () => {
  it("is created once per organization, even by concurrent callers", async () => {
    const found = await Promise.all(Array.from({ length: 6 }, () => getWalkInCustomer(a.ctx)));
    expect(new Set(found.map((c) => c.id)).size).toBe(1);
    expect(found[0]).toMatchObject({ isWalkIn: true, customerType: "walk_in", name: "Walk-in Customer" });
    const rows = await getDb()
      .select()
      .from(customers)
      .where(and(eq(customers.orgId, a.ctx.orgId), eq(customers.isWalkIn, true)));
    expect(rows.length).toBe(1);
    expect((await getWalkInCustomer(b.ctx)).id).not.toBe(found[0]!.id);
    expect((await searchCustomers(a.ctx, "walk"))[0]).toMatchObject({ isWalkIn: true });
    expect((await createCustomer(a.ctx, customer("After walk-in"))).code).toMatch(/^CUS-\d{4}$/);
  });

  it("can only be renamed", async () => {
    const walkIn = await getWalkInCustomer(a.ctx);
    await expect(
      updateCustomer(a.ctx, customerUpdate(walkIn.id, walkIn.version, "Hacked", { creditEnabled: true })),
    ).rejects.toMatchObject({ code: "INVALID_STATE" });
    await expect(setCustomerActive(a.ctx, { id: walkIn.id, isActive: false })).rejects.toMatchObject({
      code: "INVALID_STATE",
    });
    await updateWalkInCustomer(a.ctx, { name: "Counter sale", version: walkIn.version });
    await expect(updateWalkInCustomer(a.ctx, { name: "Stale", version: walkIn.version })).rejects.toMatchObject({
      code: "CONFLICT",
    });
    expect(await getWalkInCustomer(a.ctx)).toMatchObject({
      name: "Counter sale",
      creditEnabled: false,
      isActive: true,
    });
  });
});

describe("credit", () => {
  it("needs the entitlement to switch on or change, not to keep existing credit", async () => {
    const credit = await createCustomer(a.ctx, customer("Khata", { creditEnabled: true, creditLimit: "5000" }));
    await setEntitlement(getDb(), a.ctx.orgId, "sales.customer_credit", false, admin.userId);
    const ctx = await contextFor(a.ctx.userId, a.orgSlug);
    try {
      await expect(createCustomer(ctx, customer("New khata", { creditEnabled: true }))).rejects.toMatchObject({
        code: "FEATURE_DISABLED",
      });
      const plain = await createCustomer(ctx, customer("Cash only", { creditLimit: "100" }));
      expect(await getCustomer(ctx, plain.id)).toMatchObject({ creditEnabled: false, creditLimit: null });
      await expect(
        updateCustomer(ctx, customerUpdate(plain.id, 1, "Cash only", { creditEnabled: true })),
      ).rejects.toMatchObject({ code: "FEATURE_DISABLED" });
      await expect(
        updateCustomer(ctx, customerUpdate(credit.id, 1, "Khata", { creditEnabled: true, creditLimit: "9000" })),
      ).rejects.toMatchObject({ code: "FEATURE_DISABLED" });
      await updateCustomer(
        ctx,
        customerUpdate(credit.id, 1, "Khata renamed", { creditEnabled: true, creditLimit: "5000.00" }),
      );
      await updateCustomer(ctx, customerUpdate(credit.id, 2, "Khata renamed"));
      expect(await getCustomer(ctx, credit.id)).toMatchObject({ creditEnabled: false, creditLimit: null });
    } finally {
      await setEntitlement(getDb(), a.ctx.orgId, "sales.customer_credit", true, admin.userId);
    }
  });
});

describe("permissions", () => {
  it("allows managers both, cashiers customers only and viewers reads only", async () => {
    current.userId = manager;
    expect(await createSupplierAction(tenantA(), { name: "By manager" })).toMatchObject({ ok: true });

    current.userId = cashier;
    expect(await createSupplierAction(tenantA(), { name: "By cashier" })).toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
    const added = await quickAddCustomerAction(tenantA(), { name: "At the counter", phone: "" });
    expect(added).toMatchObject({ ok: true, data: { isWalkIn: false, creditEnabled: false, phone: null } });
    const walkIn = await getWalkInCustomer(a.ctx);
    expect(await updateWalkInCustomerAction(tenantA(), { name: "Walk-in", version: walkIn.version })).toMatchObject({
      ok: true,
    });

    current.userId = viewer;
    for (const result of [
      await createCustomerAction(tenantA(), { name: "V", customerType: "retail", creditEnabled: false }),
      await createSupplierAction(tenantA(), { name: "V" }),
      await setSupplierActiveAction(tenantA(), { id: walkIn.id, isActive: false }),
      await setCustomerActiveAction(tenantA(), { id: walkIn.id, isActive: false }),
    ]) {
      expect(result).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    }
    expect(await searchSuppliersAction(tenantA(), { query: "asian" })).toMatchObject({
      ok: true,
      data: [{ name: "Asian Paints" }],
    });
    expect(await searchCustomersAction(tenantA(), { query: "ravi" })).toMatchObject({ ok: true });

    // Services check too, not only the actions.
    const viewerCtx = await contextFor(viewer, a.orgSlug);
    await expect(createSupplier(viewerCtx, supplier("No"))).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(quickAddCustomer(viewerCtx, { name: "No", phone: null })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    current.userId = null;
  });
});

describe("tenant isolation", () => {
  it("hides another organization's parties from reads and writes", async () => {
    const [mine] = await getDb().select().from(suppliers).where(eq(suppliers.orgId, a.ctx.orgId)).limit(1);
    const own = await createCustomer(a.ctx, customer("Private person", { phone: "9111111111" }));

    expect(await getSupplier(b.ctx, mine!.id)).toBeNull();
    expect(await getCustomer(b.ctx, own.id)).toBeNull();
    expect(await searchSuppliers(b.ctx, "asian")).toHaveLength(1);
    expect((await searchSuppliers(b.ctx, "asian"))[0]!.id).not.toBe(mine!.id);
    expect(await searchCustomers(b.ctx, "private")).toEqual([]);
    expect((await listCustomers(b.ctx, { search: "9111111111" })).total).toBe(0);
    await expect(updateSupplier(b.ctx, supplierUpdate(mine!.id, mine!.version, "Taken"))).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(setSupplierActive(b.ctx, { id: mine!.id, isActive: false })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(updateCustomer(b.ctx, customerUpdate(own.id, 1, "Taken"))).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(setCustomerActive(b.ctx, { id: own.id, isActive: false })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});
