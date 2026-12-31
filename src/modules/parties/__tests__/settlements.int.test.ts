// The settlement engine on a real database. Purchase bills arrive in P05, so a test table registered as the
// `purchase_bill` target stands in for them: several open documents per supplier, with due dates.
import { addDays, format, parseISO } from "date-fns";
import { eq } from "drizzle-orm";
import { text, uuid } from "drizzle-orm/pg-core";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { RequestContext } from "@/core/context";
import { todayInStore } from "@/core/dates";
import { getDb } from "@/core/db";
import { bizDate, DOC_STATUSES, entryVisibility, enumText, money, type EntryVisibility } from "@/core/db/columns";
import { rsl } from "@/core/db/rsl-schema";
import { newId } from "@/core/ids";
import { assertLedgerInvariants } from "../../../../tests/helpers/ledger-invariants";
import { connectTestDb, getTestDbConfig } from "../../../../tests/integration/test-db";
import { openingBalances, settlements } from "../schema";
import { cancelOpeningBalance, saveAndPostOpeningBalances } from "../service/opening-balances";
import {
  allocateSettlement,
  getSourceAllocated,
  listOpenTargets,
  SETTLEMENT_TARGETS,
  voidSettlementsForSource,
  type AllocateSettlementInput,
} from "../settlements";
import { PAYMENT_STATUSES } from "../types";
import { newSupplier, openingRow, setupLedgerOrgs } from "./ledger-fixtures";

vi.mock("@/core/auth/ledger-access", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/core/auth/ledger-access")>()),
  requireLedgerAccess: vi.fn(),
}));

const testBills = rsl.table("rsl_test_bills", {
  id: uuid("id").primaryKey(),
  orgId: uuid("org_id").notNull(),
  storeId: uuid("store_id").notNull(),
  supplierId: uuid("supplier_id").notNull(),
  status: enumText("status", DOC_STATUSES).notNull(),
  docNumber: text("doc_number"),
  billDate: bizDate("bill_date").notNull(),
  dueDate: bizDate("due_date"),
  grandTotal: money("grand_total").notNull(),
  paidTotal: money("paid_total").notNull(),
  balanceDue: money("balance_due").notNull(),
  paymentStatus: enumText("payment_status", PAYMENT_STATUSES).notNull(),
  entryVisibility: entryVisibility(),
  updatedBy: uuid("updated_by"),
});

const registered = SETTLEMENT_TARGETS.purchase_bill;

let ctx: RequestContext;
let secondStore: RequestContext;
let other: RequestContext;
let today: string;

async function asMigrator(statement: string) {
  const sql = connectTestDb(getTestDbConfig().migratorUrl);
  try {
    await sql.unsafe(statement);
  } finally {
    await sql.end();
  }
}

beforeAll(async () => {
  await asMigrator("drop table if exists rsl.rsl_test_bills");
  await asMigrator(`create table rsl.rsl_test_bills (
    id uuid primary key, org_id uuid not null, store_id uuid not null, supplier_id uuid not null,
    status text not null, doc_number text, bill_date date not null, due_date date,
    grand_total numeric(14,2) not null, paid_total numeric(14,2) not null, balance_due numeric(14,2) not null,
    payment_status text not null, entry_visibility text not null default 'authorized', updated_by uuid)`);
  SETTLEMENT_TARGETS.purchase_bill = {
    table: testBills,
    date: testBills.billDate,
    dueDate: testBills.dueDate,
    total: testBills.grandTotal,
    ofParty: (partyType, partyId) => (partyType === "supplier" ? eq(testBills.supplierId, partyId) : null),
  };
  ({ ctx, secondStore, other } = await setupLedgerOrgs());
  today = todayInStore(ctx);
});

afterAll(async () => {
  SETTLEMENT_TARGETS.purchase_bill = registered;
  await asMigrator("drop table if exists rsl.rsl_test_bills");
});

const daysAgo = (days: number) => format(addDays(parseISO(today), -days), "yyyy-MM-dd");

async function newBill(
  supplierId: string,
  total: string,
  dates: { billDate: string; dueDate?: string },
  extra: { context?: RequestContext; status?: "draft" | "posted"; visibility?: EntryVisibility } = {},
) {
  const context = extra.context ?? ctx;
  const id = newId();
  await getDb()
    .insert(testBills)
    .values({
      id,
      orgId: context.orgId,
      storeId: context.storeId!,
      supplierId,
      status: extra.status ?? "posted",
      ...dates,
      grandTotal: total,
      paidTotal: "0",
      balanceDue: total,
      paymentStatus: "unpaid",
      entryVisibility: extra.visibility ?? "authorized",
    });
  return id;
}

async function openingBalance(supplierId: string, amount: string, date = daysAgo(40), context = ctx) {
  const [posted] = await saveAndPostOpeningBalances(context, [openingRow("supplier", supplierId, date, { amount })]);
  return posted!;
}

const allocate = (
  supplierId: string,
  amount: string,
  targets: AllocateSettlementInput["targets"] = "fifo",
  extra: { context?: RequestContext; sourceId?: string; visibility?: EntryVisibility } = {},
) =>
  getDb().transaction((tx) =>
    allocateSettlement(tx, extra.context ?? ctx, {
      partyType: "supplier",
      partyId: supplierId,
      source: { docType: "supplier_payment", docId: extra.sourceId ?? newId(), amount },
      targets,
      settledDate: today,
      entryVisibility: extra.visibility ?? "authorized",
    }),
  );

const voidSource = (sourceId: string, context = ctx) =>
  getDb().transaction((tx) => voidSettlementsForSource(tx, context, "supplier_payment", sourceId));

const opening = async (id: string) =>
  (await getDb().select().from(openingBalances).where(eq(openingBalances.id, id)))[0]!;

const bill = async (id: string) => (await getDb().select().from(testBills).where(eq(testBills.id, id)))[0]!;

async function check(storeId = ctx.storeId!) {
  const bills = await getDb().select().from(testBills).where(eq(testBills.storeId, storeId));
  await assertLedgerInvariants(storeId, {
    targets: {
      purchase_bill: bills.map((b) => ({ ...b, partyType: "supplier", partyId: b.supplierId, total: b.grandTotal })),
    },
  });
}

/** An opening balance and three bills; FIFO order: opening, second, first (due), third. */
async function openDocuments() {
  const supplier = await newSupplier(ctx);
  const ob = await openingBalance(supplier, "1000", daysAgo(40));
  const first = await newBill(supplier, "500", { billDate: daysAgo(60), dueDate: daysAgo(10) });
  const second = await newBill(supplier, "300", { billDate: daysAgo(30) });
  const third = await newBill(supplier, "700", { billDate: daysAgo(5), dueDate: daysAgo(-20) });
  return { supplier, ob: ob.id, first, second, third };
}

describe("FIFO allocation", () => {
  it("lists open documents by due date (or date) and settles the oldest first", async () => {
    const { supplier, ob, first, second, third } = await openDocuments();
    await newBill(supplier, "50", { billDate: daysAgo(90) }, { status: "draft" });

    const open = await listOpenTargets(ctx, "supplier", supplier);
    expect(open.map((t) => t.docId)).toEqual([ob, second, first, third]);
    expect(open[0]).toMatchObject({ docType: "opening_balance", dueDate: null, total: "1000.00", date: daysAgo(40) });
    expect(open[2]).toMatchObject({ docType: "purchase_bill", dueDate: daysAgo(10), balanceDue: "500.00" });

    const sourceId = newId();
    expect(await allocate(supplier, "1500", "fifo", { sourceId })).toEqual({
      allocations: [
        { docType: "opening_balance", docId: ob, amount: "1000.00" },
        { docType: "purchase_bill", docId: second, amount: "300.00" },
        { docType: "purchase_bill", docId: first, amount: "200.00" },
      ],
      unallocated: "0.00",
    });
    expect(await opening(ob)).toMatchObject({ paidTotal: "1000.00", balanceDue: "0.00", paymentStatus: "paid" });
    expect(await bill(first)).toMatchObject({ paidTotal: "200.00", balanceDue: "300.00", paymentStatus: "partial" });
    expect(await bill(third)).toMatchObject({ paidTotal: "0.00", paymentStatus: "unpaid" });
    expect((await listOpenTargets(ctx, "supplier", supplier)).map((t) => t.docId)).toEqual([first, third]);
    // The source is used up.
    expect(await allocate(supplier, "1500", "fifo", { sourceId })).toEqual({ allocations: [], unallocated: "0.00" });
    expect((await getSourceAllocated({ ...ctx, db: getDb() }, "supplier_payment", sourceId)).toFixed(2)).toBe(
      "1500.00",
    );
    await check();
  });

  it("leaves the rest of a source as an advance to allocate later", async () => {
    const supplier = await newSupplier(ctx);
    const ob = await openingBalance(supplier, "100");
    const sourceId = newId();
    expect(await allocate(supplier, "500", "fifo", { sourceId })).toMatchObject({ unallocated: "400.00" });
    const later = await newBill(supplier, "1000", { billDate: today });
    await expect(
      allocate(supplier, "500", [{ docType: "purchase_bill", docId: later, amount: "400.01" }], { sourceId }),
    ).rejects.toMatchObject({ code: "VALIDATION" });
    expect(
      await allocate(supplier, "500", [{ docType: "purchase_bill", docId: later, amount: "400" }], { sourceId }),
    ).toMatchObject({ unallocated: "0.00" });
    expect(await opening(ob.id)).toMatchObject({ paymentStatus: "paid" });
    expect(await bill(later)).toMatchObject({ balanceDue: "600.00", paymentStatus: "partial" });
    await check();
  });
});

describe("validation", () => {
  it("rejects over-allocation and bad targets, writing nothing", async () => {
    const supplier = await newSupplier(ctx);
    const ob = (await openingBalance(supplier, "100")).id;
    const draft = await newBill(supplier, "100", { billDate: today }, { status: "draft" });
    const otherSupplier = await newSupplier(ctx);
    const foreignBill = await newBill(otherSupplier, "100", { billDate: today });
    const to = (docId: string, amount: string, docType: "opening_balance" | "purchase_bill" = "purchase_bill") => ({
      docType,
      docId,
      amount,
    });
    const sourceId = newId();
    const rejected = async (targets: AllocateSettlementInput["targets"], code: string, amount = "1000") => {
      await expect(allocate(supplier, amount, targets, { sourceId })).rejects.toMatchObject({ code });
    };

    await rejected([to(ob, "100.01", "opening_balance")], "VALIDATION");
    await rejected([to(ob, "60", "opening_balance")], "VALIDATION", "50");
    await rejected([to(ob, "1", "opening_balance"), to(ob.toUpperCase(), "1", "opening_balance")], "VALIDATION");
    await rejected([to(ob, "0", "opening_balance")], "VALIDATION");
    await rejected([to(ob, "1.001", "opening_balance")], "VALIDATION");
    await rejected("fifo", "VALIDATION", "0");
    await rejected([to(draft, "1")], "INVALID_STATE");
    await rejected([to(foreignBill, "1")], "NOT_FOUND");
    await rejected([to(ob, "1")], "NOT_FOUND");
    // A valid first target is rolled back with the invalid second one.
    await rejected([to(ob, "1", "opening_balance"), to(newId(), "1")], "NOT_FOUND");

    expect(await opening(ob)).toMatchObject({ paidTotal: "0.00", paymentStatus: "unpaid" });
    expect(await getDb().select().from(settlements).where(eq(settlements.sourceDocId, sourceId))).toEqual([]);
    await check();
  });

  it("never settles an advance opening balance, and ignores bills for a customer", async () => {
    const supplier = await newSupplier(ctx);
    const [advance] = await saveAndPostOpeningBalances(ctx, [
      openingRow("supplier", supplier, today, { direction: "advance" }),
    ]);
    expect(await listOpenTargets(ctx, "supplier", supplier)).toEqual([]);
    expect(await listOpenTargets(ctx, "customer", supplier)).toEqual([]);
    await expect(
      allocate(supplier, "10", [{ docType: "opening_balance", docId: advance!.id, amount: "1" }]),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await allocate(supplier, "10")).toEqual({ allocations: [], unallocated: "10.00" });
  });
});

describe("void", () => {
  it("restores the targets once and unblocks cancellation", async () => {
    const { supplier, ob, first, second } = await openDocuments();
    const obRef = { id: ob, version: 1 };
    const sourceId = newId();
    await allocate(supplier, "1200", "fifo", { sourceId });
    await allocate(supplier, "200", [{ docType: "purchase_bill", docId: second, amount: "50" }]);
    await expect(cancelOpeningBalance(ctx, { ...obRef, reason: "x" })).rejects.toMatchObject({
      code: "INVALID_STATE",
    });
    expect(await voidSource(sourceId, secondStore)).toEqual([]);
    expect(await voidSource(sourceId, other)).toEqual([]);

    const voided = await voidSource(sourceId);
    expect(voided.map((v) => [v.docId, v.amount])).toEqual(
      expect.arrayContaining([
        [ob, "1000.00"],
        [second, "200.00"],
      ]),
    );
    expect(await voidSource(sourceId)).toEqual([]);
    expect(await opening(ob)).toMatchObject({ paidTotal: "0.00", balanceDue: "1000.00", paymentStatus: "unpaid" });
    expect(await bill(second)).toMatchObject({ paidTotal: "50.00", balanceDue: "250.00", paymentStatus: "partial" });
    expect(await bill(first)).toMatchObject({ paidTotal: "0.00" });
    const rows = await getDb().select().from(settlements).where(eq(settlements.sourceDocId, sourceId));
    expect(rows.every((r) => r.voidedAt !== null && r.voidedBy === ctx.userId)).toBe(true);
    // The source can be allocated again.
    expect(await allocate(supplier, "10", "fifo", { sourceId })).toMatchObject({ unallocated: "0.00" });
    await voidSource(sourceId);

    await cancelOpeningBalance(ctx, { ...obRef, reason: "Wrong" });
    expect((await listOpenTargets(ctx, "supplier", supplier)).map((t) => t.docId)).not.toContain(ob);
    await expect(
      allocate(supplier, "10", [{ docType: "opening_balance", docId: ob, amount: "1" }]),
    ).rejects.toMatchObject({ code: "INVALID_STATE" });
    await check();
  });
});

describe("parallel allocations", () => {
  const settled = (results: PromiseSettledResult<unknown>[]) => results.filter((r) => r.status === "fulfilled").length;

  it("cannot over-pay one target", async () => {
    const supplier = await newSupplier(ctx);
    const ob = (await openingBalance(supplier, "1000")).id;
    const manual = [{ docType: "opening_balance" as const, docId: ob, amount: "700" }];
    const results = await Promise.allSettled([allocate(supplier, "700", manual), allocate(supplier, "700", manual)]);
    expect(settled(results)).toBe(1);
    expect(await opening(ob)).toMatchObject({ paidTotal: "700.00", balanceDue: "300.00" });

    const fifo = await Promise.all([allocate(supplier, "700"), allocate(supplier, "700")]);
    expect(fifo.map((r) => r.unallocated).sort()).toEqual(["400.00", "700.00"]);
    expect(await opening(ob)).toMatchObject({ paidTotal: "1000.00", paymentStatus: "paid" });
    await check();
  });

  it("cannot over-use one source, and does not deadlock across several targets", async () => {
    const { supplier, ob, first, second, third } = await openDocuments();
    const sourceId = newId();
    const one = [{ docType: "purchase_bill" as const, docId: first, amount: "500" }];
    const two = [{ docType: "purchase_bill" as const, docId: third, amount: "500" }];
    const sameSource = await Promise.allSettled([
      allocate(supplier, "600", one, { sourceId }),
      allocate(supplier, "600", two, { sourceId }),
    ]);
    expect(settled(sameSource)).toBe(1);

    const forward = [
      { docType: "opening_balance" as const, docId: ob, amount: "100" },
      { docType: "purchase_bill" as const, docId: second, amount: "100" },
    ];
    const results = await Promise.allSettled([
      allocate(supplier, "200", forward),
      allocate(supplier, "200", [...forward].reverse()),
      allocate(supplier, "5000"),
      allocate(supplier, "100", [forward[1]!]),
    ]);
    expect(results.every((r) => r.status === "fulfilled" || r.reason.code === "VALIDATION")).toBe(true);
    expect(await listOpenTargets(ctx, "supplier", supplier)).toEqual([]);
    await check();
  });
});

describe("visibility and isolation", () => {
  it("never mixes authorized and internal entries", async () => {
    const supplier = await newSupplier(ctx);
    const internal = { ...ctx, entryView: "internal" as const };
    const ob = (await openingBalance(supplier, "100", today, internal)).id;
    const visible = await newBill(supplier, "100", { billDate: today });
    const hidden = await newBill(supplier, "100", { billDate: today }, { visibility: "internal" });

    expect((await listOpenTargets(ctx, "supplier", supplier)).map((t) => t.docId)).toEqual([visible]);
    expect((await listOpenTargets(internal, "supplier", supplier)).map((t) => t.docId).sort()).toEqual(
      [ob, hidden].sort(),
    );
    const all = { ...ctx, entryView: "consolidated" as const };
    expect(await listOpenTargets(all, "supplier", supplier)).toHaveLength(3);

    await expect(
      allocate(supplier, "10", [{ docType: "opening_balance", docId: ob, amount: "1" }]),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      allocate(supplier, "10", [{ docType: "purchase_bill", docId: visible, amount: "1" }], { visibility: "internal" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    const fifo = await allocate(supplier, "1000");
    expect(fifo.allocations.map((a) => a.docId)).toEqual([visible]);
    const sourceId = newId();
    const internalFifo = await allocate(supplier, "1000", "fifo", { visibility: "internal", sourceId });
    expect(internalFifo.allocations.map((a) => a.docId).sort()).toEqual([ob, hidden].sort());
    const rows = await getDb().select().from(settlements).where(eq(settlements.sourceDocId, sourceId));
    expect(rows.map((r) => r.entryVisibility)).toEqual(["internal", "internal"]);
    await check();
  });

  it("keeps stores and organizations apart", async () => {
    const supplier = await newSupplier(ctx);
    const ob = (await openingBalance(supplier, "100")).id;
    for (const outsider of [secondStore, other]) {
      expect(await listOpenTargets(outsider, "supplier", supplier)).toEqual([]);
      await expect(
        allocate(supplier, "10", [{ docType: "opening_balance", docId: ob, amount: "1" }], { context: outsider }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
      expect(await allocate(supplier, "10", "fifo", { context: outsider })).toMatchObject({ allocations: [] });
    }
    expect(await opening(ob)).toMatchObject({ paidTotal: "0.00" });
    await check();
  });
});
