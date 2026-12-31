// Stock on hand, and the rebuild of the balance cache from the movements (spec modules/inventory §2.8).
import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { recordAudit } from "@/core/audit";
import { withTransaction, type Db, type Tx } from "@/core/db";
import { scopeOrg, scopeStore } from "@/core/db/scope";
import { AppError } from "@/core/errors";
import { D } from "@/core/money";
import { stores } from "@/core/tenancy/schema";
import { stockBalances, stockMovements } from "../schema";
import type { StockBalance } from "../types";
import { applyMovement, emptyWacState, stockValue, type WacState } from "../wac";

type BalanceValues = Omit<StockBalance, "itemId">;

export type BalanceMismatch = {
  itemId: string;
  /** The cached balance, or null when the row is missing. */
  actual: BalanceValues | null;
  /** The balance the movements give. */
  expected: BalanceValues;
};

const balanceColumns = {
  itemId: stockBalances.itemId,
  qtyOnHand: stockBalances.qtyOnHand,
  avgCost: stockBalances.avgCost,
  stockValue: stockBalances.stockValue,
};

/**
 * Current quantity, average and value of items in the current store, keyed by item id. Items that never moved are
 * absent (treat them as zero). Holds cost: callers strip it without `cost.view`.
 */
export async function getStockOnHand(
  ctx: { db: Db | Tx; orgId: string; storeId: string | null },
  itemIds: string[],
): Promise<Map<string, StockBalance>> {
  const ids = itemIds.filter((id) => z.uuid().safeParse(id).success);
  if (ids.length === 0) return new Map();
  const rows = await ctx.db
    .select(balanceColumns)
    .from(stockBalances)
    .where(and(scopeStore(stockBalances, ctx), inArray(stockBalances.itemId, ids)));
  return new Map(rows.map((row) => [row.itemId, row]));
}

const sameBalance = (a: BalanceValues, b: BalanceValues) =>
  D(a.qtyOnHand).eq(D(b.qtyOnHand)) && D(a.avgCost).eq(D(b.avgCost)) && D(a.stockValue).eq(D(b.stockValue));

/**
 * Replays the movements of a store and reports the balances that differ. With `apply` the cached rows are corrected
 * (audited); otherwise nothing changes. The balance rows are locked meanwhile, so postings wait.
 */
export async function reconcileBalances(
  ctx: { db: Db | Tx; orgId: string; userId?: string | null },
  storeId: string,
  options: { apply?: boolean } = {},
): Promise<BalanceMismatch[]> {
  return withTransaction(ctx, async (tx) => {
    const [store] = await tx
      .select({ id: stores.id })
      .from(stores)
      .where(and(scopeOrg(stores, ctx), eq(stores.id, storeId)));
    if (!store) throw new AppError("NOT_FOUND", "Store not found.");
    const scope = { orgId: ctx.orgId, storeId };

    const moved = await tx
      .selectDistinct({ itemId: stockMovements.itemId })
      .from(stockMovements)
      .where(scopeStore(stockMovements, scope));
    const cached = await tx
      .select({ itemId: stockBalances.itemId })
      .from(stockBalances)
      .where(scopeStore(stockBalances, scope));
    const itemIds = [...new Set([...moved, ...cached].map((row) => row.itemId))].sort();
    if (itemIds.length === 0) return [];

    // Same order as the ledger writer. Movements of locked items cannot change until commit.
    const balances = await tx
      .select(balanceColumns)
      .from(stockBalances)
      .where(and(scopeStore(stockBalances, scope), inArray(stockBalances.itemId, itemIds)))
      .orderBy(asc(stockBalances.itemId))
      .for("update");
    const movements = await tx
      .select({
        itemId: stockMovements.itemId,
        qtyIn: stockMovements.qtyIn,
        qtyOut: stockMovements.qtyOut,
        unitCost: stockMovements.unitCost,
        reversesMovementId: stockMovements.reversesMovementId,
      })
      .from(stockMovements)
      .where(and(scopeStore(stockMovements, scope), inArray(stockMovements.itemId, itemIds)))
      .orderBy(asc(stockMovements.seq));

    const states = new Map<string, WacState>(itemIds.map((id) => [id, emptyWacState()]));
    for (const movement of movements) {
      const inward = D(movement.qtyIn).gt(0);
      states.set(
        movement.itemId,
        applyMovement(states.get(movement.itemId)!, {
          direction: inward ? "in" : "out",
          qty: D(inward ? movement.qtyIn : movement.qtyOut),
          unitCost: D(movement.unitCost),
          reversal: movement.reversesMovementId !== null,
        }),
      );
    }

    const actualOf = new Map(balances.map((row) => [row.itemId, row]));
    const mismatches: BalanceMismatch[] = [];
    for (const [itemId, state] of states) {
      const expected = {
        qtyOnHand: state.qty.toFixed(3),
        avgCost: state.avgCost.toFixed(6),
        stockValue: stockValue(state).toFixed(2),
      };
      const row = actualOf.get(itemId);
      const actual = row ? { qtyOnHand: row.qtyOnHand, avgCost: row.avgCost, stockValue: row.stockValue } : null;
      if (!actual || !sameBalance(actual, expected)) mismatches.push({ itemId, actual, expected });
    }

    if (options.apply && mismatches.length > 0) {
      for (const { itemId, expected } of mismatches) {
        await tx
          .insert(stockBalances)
          .values({ ...scope, itemId, ...expected })
          .onConflictDoUpdate({ target: [stockBalances.storeId, stockBalances.itemId], set: expected });
      }
      // Quantities only: the audit log is not the place for blended costs (spec 11 §3).
      await recordAudit(
        tx,
        { userId: ctx.userId ?? null, orgId: ctx.orgId },
        {
          action: "stock.reconcile",
          entityType: "store",
          entityId: storeId,
          storeId,
          summary: `Corrected ${mismatches.length} stock balances from the movements`,
          before: mismatches.map((m) => ({ itemId: m.itemId, qtyOnHand: m.actual?.qtyOnHand ?? null })),
          after: mismatches.map((m) => ({ itemId: m.itemId, qtyOnHand: m.expected.qtyOnHand })),
        },
      );
    }
    return mismatches;
  });
}
