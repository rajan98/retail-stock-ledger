// Stock ledger invariants of one store (spec 02 §9), checked independently of the ledger code. Party invariants are
// added with the party ledger (P04).
import { asc, eq } from "drizzle-orm";
import { expect } from "vitest";
import { getDb } from "@/core/db";
import { stockAdjustments, stockBalances, stockCounts, stockMovements } from "@/core/db/schema";
import { D, roundMoney, sum } from "@/core/money";

/** Fails the test when a balance, running quantity, value or cancelled document of the store is inconsistent. */
export async function assertLedgerInvariants(storeId: string): Promise<void> {
  const db = getDb();
  const movements = await db
    .select()
    .from(stockMovements)
    .where(eq(stockMovements.storeId, storeId))
    .orderBy(asc(stockMovements.seq));
  const balances = await db.select().from(stockBalances).where(eq(stockBalances.storeId, storeId));
  const problems: string[] = [];

  const running = new Map<string, { qty: ReturnType<typeof D>; avgCost: string }>();
  for (const m of movements) {
    const moved = D(m.qtyIn).plus(m.qtyOut);
    const qty = (running.get(m.itemId)?.qty ?? D(0)).plus(m.qtyIn).minus(m.qtyOut);
    running.set(m.itemId, { qty, avgCost: m.avgCostAfter });
    if (!qty.eq(m.balanceQtyAfter)) {
      problems.push(`movement ${m.seq}: balance_qty_after ${m.balanceQtyAfter}, expected ${qty.toFixed()}`);
    }
    if (!roundMoney(moved.times(m.unitCost)).eq(m.value)) {
      problems.push(`movement ${m.seq}: value ${m.value} is not ${moved.toFixed()} × ${m.unitCost}`);
    }
  }

  const balanceOf = new Map(balances.map((b) => [b.itemId, b]));
  for (const itemId of new Set([...running.keys(), ...balanceOf.keys()])) {
    const balance = balanceOf.get(itemId);
    const last = running.get(itemId);
    if (!balance) {
      problems.push(`item ${itemId}: movements without a balance row`);
      continue;
    }
    if (!D(balance.qtyOnHand).eq(last?.qty ?? D(0))) {
      problems.push(`item ${itemId}: on hand ${balance.qtyOnHand}, movements give ${last?.qty.toFixed() ?? 0}`);
    }
    if (!D(balance.avgCost).eq(last?.avgCost ?? "0")) {
      problems.push(`item ${itemId}: average ${balance.avgCost}, last movement has ${last?.avgCost ?? 0}`);
    }
    if (!roundMoney(D(balance.qtyOnHand).times(balance.avgCost)).eq(balance.stockValue)) {
      problems.push(`item ${itemId}: stock value ${balance.stockValue} is not quantity × average`);
    }
  }

  // A cancelled or reversed document nets to zero in quantity and value for every item.
  const cancelled = [
    ...(await db
      .select({ id: stockAdjustments.id, status: stockAdjustments.status })
      .from(stockAdjustments)
      .where(eq(stockAdjustments.storeId, storeId))),
    ...(await db
      .select({ id: stockCounts.id, status: stockCounts.status })
      .from(stockCounts)
      .where(eq(stockCounts.storeId, storeId))),
  ]
    .filter((doc) => doc.status === "cancelled")
    .map((doc) => doc.id);
  const reversedDocs = new Set([...cancelled, ...movements.filter((m) => m.reversesMovementId).map((m) => m.docId)]);
  for (const docId of reversedDocs) {
    const ofDoc = movements.filter((m) => m.docId === docId);
    for (const itemId of new Set(ofDoc.map((m) => m.itemId))) {
      const lines = ofDoc.filter((m) => m.itemId === itemId);
      const qty = sum(lines.map((m) => D(m.qtyIn).minus(m.qtyOut)));
      const value = sum(lines.map((m) => (D(m.qtyIn).gt(0) ? D(m.value) : D(m.value).negated())));
      if (!qty.isZero() || !value.isZero()) {
        problems.push(
          `document ${docId}, item ${itemId}: does not net to zero (${qty.toFixed()} / ${value.toFixed()})`,
        );
      }
    }
  }

  expect(problems, "stock ledger invariants").toEqual([]);
}
