// The party ledger writer and opening balances through the services and actions, on a real database.
import { and, asc, eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { listEntityAudit } from "@/core/audit/queries";
import { requireLedgerAccess } from "@/core/auth/ledger-access";
import type { AuthSession } from "@/core/auth/provider";
import type { RequestContext } from "@/core/context";
import { todayInStore } from "@/core/dates";
import { getDb, type Tx } from "@/core/db";
import { AppError } from "@/core/errors";
import { newId } from "@/core/ids";
import { dayClosings } from "@/core/period-lock/schema";
import { assertLedgerInvariants } from "../../../../tests/helpers/ledger-invariants";
import { connectTestDb, getTestDbConfig } from "../../../../tests/integration/test-db";
import { postPartyLedger, reversePartyLedgerForDocument, type PartyLedgerEntryInput } from "../ledger";
import { cancelOpeningBalanceAction, saveOpeningBalancesAction } from "../opening-balance-actions";
import { listOpeningBalances } from "../queries/opening-balances";
import { openingBalances, partyLedgerEntries } from "../schema";
import { cancelOpeningBalance, saveAndPostOpeningBalances } from "../service/opening-balances";
import { allocateSettlement } from "../settlements";
import { newCustomer, newSupplier, openingRow, setupLedgerOrgs } from "./ledger-fixtures";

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
let today: string;

beforeAll(async () => {
  ({ ctx, secondStore, other, cashier } = await setupLedgerOrgs());
  today = todayInStore(ctx);
});

const transaction = <T>(fn: (tx: Tx) => Promise<T>) => getDb().transaction(fn);

const post = (context: RequestContext, entries: PartyLedgerEntryInput[], docId = newId()) =>
  transaction((tx) =>
    postPartyLedger(tx, context, entries, {
      docType: "supplier_payment",
      docId,
      entryDate: today,
      entryVisibility: "authorized",
    }),
  );

const entriesOf = (docId: string) =>
  getDb()
    .select()
    .from(partyLedgerEntries)
    .where(eq(partyLedgerEntries.docId, docId))
    .orderBy(asc(partyLedgerEntries.seq));

const balanceOf = async (partyId: string) => {
  const [row] = await getDb()
    .select({ net: sql<string>`coalesce(sum(${partyLedgerEntries.credit} - ${partyLedgerEntries.debit}), 0)::text` })
    .from(partyLedgerEntries)
    .where(eq(partyLedgerEntries.partyId, partyId));
  return row!.net;
};

describe("postPartyLedger", () => {
  it("writes the entries of a document in order", async () => {
    const supplier = await newSupplier(ctx);
    const docId = newId();
    const written = await post(
      ctx,
      [
        { partyType: "supplier", partyId: supplier, credit: "500", narration: "Bill" },
        { partyType: "supplier", partyId: supplier, debit: "120.50" },
      ],
      docId,
    );
    expect(written).toMatchObject([
      { debit: "0.00", credit: "500.00", narration: "Bill", storeId: ctx.storeId, createdBy: ctx.userId },
      { debit: "120.50", credit: "0.00", entryDate: today, entryVisibility: "authorized" },
    ]);
    expect(await balanceOf(supplier)).toBe("379.50");
  });

  it("needs exactly one positive side", async () => {
    const supplier = await newSupplier(ctx);
    for (const sides of [{}, { debit: "0" }, { debit: "1", credit: "1" }, { debit: "-1" }, { credit: "0.001" }]) {
      await expect(post(ctx, [{ partyType: "supplier", partyId: supplier, ...sides }])).rejects.toMatchObject({
        code: "VALIDATION",
      });
    }
  });

  it("rejects the walk-in customer and parties of another organization", async () => {
    const walkIn = await newCustomer(ctx, { isWalkIn: true });
    await expect(post(ctx, [{ partyType: "customer", partyId: walkIn, debit: "1" }])).rejects.toMatchObject({
      code: "VALIDATION",
    });
    const foreign = await newSupplier(other);
    await expect(post(ctx, [{ partyType: "supplier", partyId: foreign, credit: "1" }])).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(post(ctx, [{ partyType: "customer", partyId: foreign, debit: "1" }])).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    const mine = await newSupplier(ctx);
    await expect(
      post({ ...ctx, storeId: other.storeId }, [{ partyType: "supplier", partyId: mine, credit: "1" }]),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await balanceOf(walkIn)).toBe("0");
  });

  it("mirrors a document's entries once, only in its store", async () => {
    const customer = await newCustomer(ctx);
    const docId = newId();
    await post(ctx, [{ partyType: "customer", partyId: customer, debit: "300", narration: "Sale" }], docId);
    const reverse = (context: RequestContext) =>
      transaction((tx) => reversePartyLedgerForDocument(tx, context, "supplier_payment", docId));
    expect(await reverse(secondStore)).toEqual([]);
    expect(await reverse(other)).toEqual([]);
    const [original] = await entriesOf(docId);
    expect(await reverse(ctx)).toMatchObject([
      { debit: "0.00", credit: "300.00", reversesEntryId: original!.id, narration: "Reversal: Sale" },
    ]);
    expect(await reverse(ctx)).toEqual([]);
    expect(await entriesOf(docId)).toHaveLength(2);
    expect(await balanceOf(customer)).toBe("0.00");
  });

  it("is append-only for every role", async () => {
    const supplier = await newSupplier(ctx);
    const [entry] = await post(ctx, [{ partyType: "supplier", partyId: supplier, credit: "1" }]);
    const byId = eq(partyLedgerEntries.id, entry!.id);
    await expect(getDb().update(partyLedgerEntries).set({ narration: "x" }).where(byId)).rejects.toThrow();
    await expect(getDb().delete(partyLedgerEntries).where(byId)).rejects.toThrow();
    const migrator = connectTestDb(getTestDbConfig().migratorUrl);
    try {
      await expect(migrator`delete from rsl.rsl_party_ledger_entries where id = ${entry!.id}`).rejects.toThrow(
        /append-only|not allowed|forbid/i,
      );
    } finally {
      await migrator.end();
    }
    expect(await entriesOf(entry!.docId)).toHaveLength(1);
  });
});

describe("opening balances", () => {
  it("posts them with numbers, the right ledger side and open amounts", async () => {
    const [s1, s2] = [await newSupplier(ctx), await newSupplier(ctx)];
    const [c1, c2] = [await newCustomer(ctx), await newCustomer(ctx)];
    const posted = await saveAndPostOpeningBalances(ctx, [
      openingRow("supplier", s1, today, { amount: "1000.50", notes: "Old khata" }),
      openingRow("supplier", s2, today, { direction: "advance", amount: "200" }),
      openingRow("customer", c1, today, { amount: "300" }),
      openingRow("customer", c2, today, { direction: "advance", amount: "40" }),
    ]);
    expect(posted.map((p) => p.number.split("/")[1])).toEqual(["OB", "OB", "OB", "OB"]);
    expect(posted[0]!.number).toMatch(/^MN\/OB\/\d\d-\d\d\/00001$/);
    expect(await balanceOf(s1)).toBe("1000.50");
    expect(await balanceOf(s2)).toBe("-200.00");
    expect(await balanceOf(c1)).toBe("-300.00");
    expect(await balanceOf(c2)).toBe("40.00");

    const rows = await listOpeningBalances(ctx);
    expect(rows.filter((r) => [s1, s2, c1, c2].includes(r.partyId))).toHaveLength(4);
    expect(rows.find((r) => r.partyId === s1)).toMatchObject({
      status: "posted",
      amount: "1000.50",
      balanceDue: "1000.50",
      paidTotal: "0.00",
      paymentStatus: "unpaid",
      notes: "Old khata",
      partyName: expect.stringContaining("Supplier"),
    });
    expect(rows.find((r) => r.partyId === s2)).toMatchObject({ balanceDue: "0.00", paymentStatus: "paid" });
    expect((await listOpeningBalances(ctx, { partyType: "customer" })).every((r) => r.partyType === "customer")).toBe(
      true,
    );
    expect((await listEntityAudit(ctx, "opening_balance", posted[0]!.id)).map((a) => a.action)).toEqual([
      "opening_balance.post",
    ]);
    await assertLedgerInvariants(ctx.storeId!);
  });

  it("allows one per party and store, all or none, and not for the walk-in customer", async () => {
    const supplier = await newSupplier(ctx, "Asian Paints");
    const fresh = await newSupplier(ctx);
    await saveAndPostOpeningBalances(ctx, [openingRow("supplier", supplier, today)]);
    await expect(
      saveAndPostOpeningBalances(ctx, [openingRow("supplier", fresh, today), openingRow("supplier", supplier, today)]),
    ).rejects.toMatchObject({ code: "CONFLICT", message: expect.stringContaining("Asian Paints") });
    await expect(
      saveAndPostOpeningBalances(ctx, [openingRow("supplier", fresh, today), openingRow("supplier", fresh, today)]),
    ).rejects.toMatchObject({ code: "VALIDATION" });
    expect(await balanceOf(fresh)).toBe("0");
    // Another store keeps its own opening balance of the same party.
    await saveAndPostOpeningBalances(secondStore, [openingRow("supplier", supplier, today, { amount: "5" })]);
    expect(await balanceOf(supplier)).toBe("1005.00");
    await assertLedgerInvariants(secondStore.storeId!);
  });

  it("rejects the walk-in customer and another organization's party", async () => {
    const foreign = await newSupplier(other);
    await expect(saveAndPostOpeningBalances(ctx, [openingRow("supplier", foreign, today)])).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    const walkIn = await newCustomer(other, { isWalkIn: true });
    await expect(saveAndPostOpeningBalances(other, [openingRow("customer", walkIn, today)])).rejects.toMatchObject({
      code: "VALIDATION",
    });
  });

  it("cancels with reversal entries, frees the party, and hides other stores", async () => {
    const supplier = await newSupplier(ctx);
    const [posted] = await saveAndPostOpeningBalances(ctx, [openingRow("supplier", supplier, today)]);
    for (const outsider of [secondStore, other]) {
      await expect(cancelOpeningBalance(outsider, { ...posted!, reason: "x" })).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      expect((await listOpeningBalances(outsider)).map((r) => r.id)).not.toContain(posted!.id);
    }
    await expect(cancelOpeningBalance(ctx, { id: posted!.id, version: 9, reason: "x" })).rejects.toMatchObject({
      code: "CONFLICT",
    });
    await cancelOpeningBalance(ctx, { ...posted!, reason: "Wrong amount" });
    await expect(cancelOpeningBalance(ctx, { ...posted!, reason: "x" })).rejects.toMatchObject({
      code: "INVALID_STATE",
    });
    expect(await balanceOf(supplier)).toBe("0.00");
    expect((await listOpeningBalances(ctx)).map((r) => r.id)).not.toContain(posted!.id);
    expect((await listOpeningBalances(ctx, { includeCancelled: true })).find((r) => r.id === posted!.id)).toMatchObject(
      {
        status: "cancelled",
        cancelReason: "Wrong amount",
        version: 2,
      },
    );
    await saveAndPostOpeningBalances(ctx, [openingRow("supplier", supplier, today, { amount: "7" })]);
    expect(await balanceOf(supplier)).toBe("7.00");
    await assertLedgerInvariants(ctx.storeId!);
  });

  it("is blocked on a closed day", async () => {
    const supplier = await newSupplier(ctx);
    const another = await newSupplier(ctx);
    const date = "2026-05-05";
    const [posted] = await saveAndPostOpeningBalances(ctx, [openingRow("supplier", supplier, date)]);
    await getDb()
      .update(dayClosings)
      .set({ status: "closed" })
      .where(and(eq(dayClosings.storeId, ctx.storeId!), eq(dayClosings.businessDate, date)));
    await expect(saveAndPostOpeningBalances(ctx, [openingRow("supplier", another, date)])).rejects.toMatchObject({
      code: "PERIOD_LOCKED",
    });
    await expect(cancelOpeningBalance(ctx, { ...posted!, reason: "x" })).rejects.toMatchObject({
      code: "PERIOD_LOCKED",
    });
    await expect(
      saveAndPostOpeningBalances(ctx, [openingRow("supplier", another, "2999-01-01")]),
    ).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("keeps internal balances out of the authorized view, and the consolidated view read-only", async () => {
    const supplier = await newSupplier(ctx);
    const internal = { ...ctx, entryView: "internal" as const };
    const [posted] = await saveAndPostOpeningBalances(internal, [openingRow("supplier", supplier, today)]);
    expect((await entriesOf(posted!.id))[0]!.entryVisibility).toBe("internal");
    expect((await listOpeningBalances(ctx)).map((r) => r.id)).not.toContain(posted!.id);
    expect(await listEntityAudit(ctx, "opening_balance", posted!.id)).toEqual([]);
    await expect(cancelOpeningBalance(ctx, { ...posted!, reason: "x" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    // The hidden balance still blocks a second one, without saying why.
    await expect(saveAndPostOpeningBalances(ctx, [openingRow("supplier", supplier, today)])).rejects.toMatchObject({
      code: "VALIDATION",
      message: expect.not.stringContaining("already"),
    });

    const all = { ...ctx, entryView: "consolidated" as const };
    expect((await listOpeningBalances(all)).map((r) => r.id)).toContain(posted!.id);
    await expect(cancelOpeningBalance(all, { ...posted!, reason: "x" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(saveAndPostOpeningBalances(all, [openingRow("supplier", supplier, today)])).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await cancelOpeningBalance(internal, { ...posted!, reason: "x" });
    expect((await entriesOf(posted!.id)).map((e) => e.entryVisibility)).toEqual(["internal", "internal"]);
    await assertLedgerInvariants(ctx.storeId!);
  });

  it("rechecks the restricted view when posting and cancelling internal balances", async () => {
    const supplier = await newSupplier(ctx);
    const internal = { ...ctx, entryView: "internal" as const };
    const recheck = vi.mocked(requireLedgerAccess);
    const revoked = new AppError("FORBIDDEN", "locked");

    recheck.mockRejectedValueOnce(revoked);
    await expect(saveAndPostOpeningBalances(internal, [openingRow("supplier", supplier, today)])).rejects.toBe(revoked);
    expect(await balanceOf(supplier)).toBe("0");

    const [posted] = await saveAndPostOpeningBalances(internal, [openingRow("supplier", supplier, today)]);
    expect(recheck).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), "internal");
    recheck.mockRejectedValueOnce(revoked);
    await expect(cancelOpeningBalance(internal, { ...posted!, reason: "x" })).rejects.toBe(revoked);
    expect(await entriesOf(posted!.id)).toHaveLength(1);
  });

  it("serializes racing posts, and a cancellation against an allocation", async () => {
    const supplier = await newSupplier(ctx);
    const posts = await Promise.allSettled([
      saveAndPostOpeningBalances(ctx, [openingRow("supplier", supplier, today)]),
      saveAndPostOpeningBalances(ctx, [openingRow("supplier", supplier, today)]),
    ]);
    expect(posts.filter((p) => p.status === "fulfilled")).toHaveLength(1);
    expect(posts.find((p) => p.status === "rejected")).toMatchObject({ reason: { code: "CONFLICT" } });
    const posted = posts.flatMap((p) => (p.status === "fulfilled" ? p.value : []))[0]!;

    const results = await Promise.allSettled([
      cancelOpeningBalance(ctx, { ...posted, reason: "x" }),
      transaction((tx) =>
        allocateSettlement(tx, ctx, {
          partyType: "supplier",
          partyId: supplier,
          source: { docType: "supplier_payment", docId: newId(), amount: "100" },
          targets: [{ docType: "opening_balance", docId: posted.id, amount: "100" }],
          settledDate: today,
          entryVisibility: "authorized",
        }),
      ),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await assertLedgerInvariants(ctx.storeId!);
  });

  it("needs org.settings.manage, through the actions too", async () => {
    const supplier = await newSupplier(ctx);
    const tenant = { orgSlug: ctx.orgSlug, storeCode: "main" };
    const input = {
      rows: [
        {
          partyType: "supplier" as const,
          partyId: supplier,
          asOfDate: today,
          direction: "payable" as const,
          amount: "12",
          notes: "",
        },
      ],
    };

    await expect(saveAndPostOpeningBalances(cashier, [openingRow("supplier", supplier, today)])).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    current.userId = cashier.userId;
    expect(await saveOpeningBalancesAction(tenant, input)).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    current.userId = ctx.userId;
    const saved = await saveOpeningBalancesAction(tenant, input);
    expect(saved).toMatchObject({ ok: true, data: [{ partyId: supplier, version: 1 }] });
    if (!saved.ok) throw new Error("unexpected");
    const { id, version } = saved.data[0]!;
    expect(await cancelOpeningBalanceAction(tenant, { id, version, reason: "" })).toMatchObject({
      ok: false,
      error: { code: "VALIDATION" },
    });
    expect(await cancelOpeningBalanceAction(tenant, { id, version, reason: "Mistake" })).toMatchObject({ ok: true });
    const [row] = await getDb().select().from(openingBalances).where(eq(openingBalances.id, id));
    expect(row!.status).toBe("cancelled");
  });
});
