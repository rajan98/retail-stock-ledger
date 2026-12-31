// Balances, statements and aging on a real database.
import { addDays, format, parseISO } from "date-fns";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { RequestContext } from "@/core/context";
import { todayInStore } from "@/core/dates";
import { withTransaction, getDb } from "@/core/db";
import type { EntryVisibility } from "@/core/db/columns";
import type { DocType } from "@/core/documents/types";
import { newId } from "@/core/ids";
import { postPartyLedger, type PartyLedgerEntryInput } from "../ledger";
import { agingBucketOf, getAging, getPartyFigures } from "../queries/aging";
import { getPartyBalance, getPartyBalances } from "../queries/balances";
import { getPartyStatement } from "../queries/statements";
import { cancelOpeningBalance, saveAndPostOpeningBalances } from "../service/opening-balances";
import { allocateSettlement } from "../settlements";
import { newCustomer, newSupplier, openingRow, setupLedgerOrgs } from "./ledger-fixtures";

vi.mock("@/core/auth/ledger-access", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/core/auth/ledger-access")>()),
  requireLedgerAccess: vi.fn(),
}));

let ctx: RequestContext;
let secondStore: RequestContext;
let other: RequestContext;
let today: string;

beforeAll(async () => {
  ({ ctx, secondStore, other } = await setupLedgerOrgs());
  today = todayInStore(ctx);
});

const daysAgo = (days: number) => format(addDays(parseISO(today), -days), "yyyy-MM-dd");

async function opening(
  partyType: "supplier" | "customer",
  partyId: string,
  amount: string,
  date: string,
  extra: { context?: RequestContext; direction?: "advance" } = {},
) {
  const [posted] = await saveAndPostOpeningBalances(extra.context ?? ctx, [
    openingRow(partyType, partyId, date, { amount, ...(extra.direction ? { direction: extra.direction } : {}) }),
  ]);
  return posted!;
}

/** Ledger entries of a document that has no table yet (bills and payments arrive in P05). */
async function post(
  entry: PartyLedgerEntryInput,
  docType: DocType,
  entryDate: string,
  visibility: EntryVisibility = "authorized",
) {
  const docId = newId();
  await withTransaction({ db: getDb() }, (tx) =>
    postPartyLedger(tx, ctx, [entry], { docType, docId, entryDate, entryVisibility: visibility }),
  );
  return docId;
}

const view = (context: RequestContext, entryView: RequestContext["entryView"]): RequestContext => ({
  ...context,
  entryView,
});

describe("opening balance of a supplier", () => {
  it("shows in the statement, the balance and the right aging bucket", async () => {
    const supplier = await newSupplier(ctx);
    const posted = await opening("supplier", supplier, "2500.50", daysAgo(40));

    expect(await getPartyBalance(ctx, "supplier", supplier)).toBe("2500.50");

    const statement = await getPartyStatement(ctx, "supplier", supplier);
    expect(statement).toMatchObject({ openingBalance: "0.00", closingBalance: "2500.50", totalCredit: "2500.50" });
    expect(statement.entries).toEqual([
      expect.objectContaining({
        date: daysAgo(40),
        docType: "opening_balance",
        docId: posted.id,
        docNumber: posted.number,
        debit: "0.00",
        credit: "2500.50",
        balance: "2500.50",
        isReversal: false,
      }),
    ]);

    const aging = await getAging(ctx, "supplier", { partyIds: [supplier] });
    expect(aging.asOf).toBe(today);
    expect(aging.rows).toHaveLength(1);
    expect(aging.totals).toEqual({
      buckets: { "0-30": "0.00", "31-60": "2500.50", "61-90": "0.00", "90+": "0.00" },
      total: "2500.50",
      overdue: "2500.50",
    });
    expect(await getPartyFigures(ctx, "supplier", [supplier])).toEqual({
      balances: { [supplier]: "2500.50" },
      overdue: { [supplier]: "2500.50" },
    });
  });

  it("nets to zero and leaves the aging after cancellation", async () => {
    const supplier = await newSupplier(ctx);
    const posted = await opening("supplier", supplier, "700", daysAgo(5));
    await cancelOpeningBalance(ctx, { id: posted.id, version: posted.version, reason: "Wrong party" });

    expect(await getPartyBalance(ctx, "supplier", supplier)).toBe("0.00");
    const statement = await getPartyStatement(ctx, "supplier", supplier);
    expect(statement.entries.map((e) => [e.balance, e.isReversal])).toEqual([
      ["700.00", false],
      ["0.00", true],
    ]);
    expect((await getAging(ctx, "supplier", { partyIds: [supplier] })).rows).toEqual([]);
  });
});

describe("statement period", () => {
  it("carries earlier entries into the opening balance and runs the balance", async () => {
    const supplier = await newSupplier(ctx);
    await opening("supplier", supplier, "1000", daysAgo(60));
    await post({ partyType: "supplier", partyId: supplier, debit: "300" }, "supplier_payment", daysAgo(30));
    await post({ partyType: "supplier", partyId: supplier, credit: "450" }, "purchase_bill", daysAgo(10));
    await post({ partyType: "supplier", partyId: supplier, debit: "1500" }, "supplier_payment", daysAgo(2));

    const statement = await getPartyStatement(ctx, "supplier", supplier, { from: daysAgo(30), to: daysAgo(5) });
    expect(statement.openingBalance).toBe("1000.00");
    expect(statement.entries.map((e) => [e.docType, e.balance])).toEqual([
      ["supplier_payment", "700.00"],
      ["purchase_bill", "1150.00"],
    ]);
    expect(statement).toMatchObject({ totalDebit: "300.00", totalCredit: "450.00", closingBalance: "1150.00" });

    // More paid than owed is an advance, and an unreadable date does not filter.
    const all = await getPartyStatement(ctx, "supplier", supplier, { from: "soon", to: "" });
    expect(all).toMatchObject({ from: null, to: null, openingBalance: "0.00", closingBalance: "-350.00" });
    expect(await getPartyBalance(ctx, "supplier", supplier)).toBe("-350.00");
  });

  it("signs customer entries as receivable", async () => {
    const customer = await newCustomer(ctx);
    await opening("customer", customer, "800", daysAgo(3));
    await post({ partyType: "customer", partyId: customer, credit: "200" }, "customer_receipt", daysAgo(1));

    const statement = await getPartyStatement(ctx, "customer", customer, { from: daysAgo(2) });
    expect(statement).toMatchObject({ openingBalance: "800.00", closingBalance: "600.00" });
    expect(await getPartyBalances(ctx, "customer", [customer, newId(), "not-an-id"])).toEqual({
      [customer]: "600.00",
    });
    // The same id is nothing as a supplier.
    expect(await getPartyBalance(ctx, "supplier", customer)).toBe("0.00");
  });
});

describe("aging", () => {
  it("has the documented bucket edges", () => {
    expect([-5, 0, 30, 31, 60, 61, 90, 91].map(agingBucketOf)).toEqual([
      "0-30",
      "0-30",
      "0-30",
      "31-60",
      "31-60",
      "61-90",
      "61-90",
      "90+",
    ]);
  });

  it("buckets what is still due per party and overall, without advances", async () => {
    const [first, second, advanced] = [await newCustomer(ctx), await newCustomer(ctx), await newCustomer(ctx)];
    const target = await opening("customer", first, "1000", daysAgo(100));
    await opening("customer", second, "50", today);
    await opening("customer", advanced, "90", daysAgo(100), { direction: "advance" });
    await withTransaction({ db: getDb() }, (tx) =>
      allocateSettlement(tx, ctx, {
        partyType: "customer",
        partyId: first,
        source: { docType: "customer_receipt", docId: newId(), amount: "400" },
        targets: [{ docType: "opening_balance", docId: target.id, amount: "400" }],
        settledDate: today,
        entryVisibility: "authorized",
      }),
    );

    const aging = await getAging(ctx, "customer", { partyIds: [first, second, advanced] });
    expect(Object.fromEntries(aging.rows.map((row) => [row.partyId, [row.total, row.overdue]]))).toEqual({
      [first]: ["600.00", "600.00"],
      [second]: ["50.00", "0.00"],
    });
    expect(aging.totals.buckets).toEqual({ "0-30": "50.00", "31-60": "0.00", "61-90": "0.00", "90+": "600.00" });

    // Without ids every party with entries is included; an earlier date leaves out later documents.
    const all = await getAging(ctx, "customer");
    expect(all.rows.map((row) => row.partyId)).toEqual(expect.arrayContaining([first, second]));
    const earlier = await getAging(ctx, "customer", { asOf: daysAgo(10), partyIds: [first, second] });
    expect(earlier.rows.map((row) => row.partyId)).toEqual([first]);
    expect(earlier.totals.buckets["61-90"]).toBe("600.00");
  });
});

describe("isolation", () => {
  it("never blends rows of the other entry view", async () => {
    const supplier = await newSupplier(ctx);
    const hidden = await newSupplier(ctx);
    const internal = view(ctx, "internal");
    await opening("supplier", supplier, "100", daysAgo(45));
    await post({ partyType: "supplier", partyId: supplier, credit: "40" }, "purchase_bill", daysAgo(1), "internal");
    await opening("supplier", hidden, "900", daysAgo(45), { context: internal });

    expect(await getPartyBalance(ctx, "supplier", supplier)).toBe("100.00");
    expect(await getPartyBalance(internal, "supplier", supplier)).toBe("40.00");
    expect(await getPartyBalance(view(ctx, "consolidated"), "supplier", supplier)).toBe("140.00");
    expect((await getPartyStatement(ctx, "supplier", supplier)).entries).toHaveLength(1);
    expect((await getPartyStatement(view(ctx, "consolidated"), "supplier", supplier)).entries).toHaveLength(2);

    const ids = [supplier, hidden];
    expect(await getPartyFigures(ctx, "supplier", ids)).toEqual({
      balances: { [supplier]: "100.00" },
      overdue: { [supplier]: "100.00" },
    });
    expect((await getAging(internal, "supplier", { partyIds: ids })).totals.total).toBe("900.00");
    expect((await getAging(view(ctx, "consolidated"), "supplier", { partyIds: ids })).totals.total).toBe("1000.00");
    expect((await getAging(ctx, "supplier")).rows.map((row) => row.partyId)).not.toContain(hidden);
  });

  it("is per store and per organization", async () => {
    const supplier = await newSupplier(ctx);
    await opening("supplier", supplier, "100", daysAgo(45));
    await opening("supplier", supplier, "25", daysAgo(45), { context: secondStore });

    expect(await getPartyBalance(ctx, "supplier", supplier)).toBe("100.00");
    expect(await getPartyBalance(secondStore, "supplier", supplier)).toBe("25.00");
    expect((await getAging(secondStore, "supplier", { partyIds: [supplier] })).totals.total).toBe("25.00");

    expect(await getPartyBalance(other, "supplier", supplier)).toBe("0.00");
    expect((await getPartyStatement(other, "supplier", supplier)).entries).toEqual([]);
    expect((await getAging(other, "supplier", { partyIds: [supplier] })).rows).toEqual([]);
    expect((await getAging(other, "supplier")).rows).toEqual([]);
  });
});
