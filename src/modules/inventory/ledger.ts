// The only writer of rsl_stock_movements and rsl_stock_balances (spec modules/inventory §2, spec 02 §4).
import "server-only";
import { and, asc, desc, eq, gt, inArray, isNull, notExists, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { EntryVisibility, Tx } from "@/core/db";
import { items, units } from "@/core/db/schema";
import { scopeOrg, scopeStore } from "@/core/db/scope";
import type { DocType } from "@/core/documents/types";
import { AppError } from "@/core/errors";
import { D, type Decimal } from "@/core/money";
import { getSetting } from "@/core/settings";
import { stores } from "@/core/tenancy/schema";
import { lockBaseUnits } from "@/modules/catalog";
import { stockBalances, stockMovements } from "./schema";
import {
  INWARD_MOVEMENTS,
  type InsufficientStockDetails,
  type LineDirection,
  type MovementInput,
  type MovementType,
  type RecordStockOptions,
} from "./types";
import { applyMovement, movementValue, stockValue, type WacState } from "./wac";

/** The tenant and store whose stock is written (a `RequestContext` of a store page fits). */
export type StockContext = { orgId: string; storeId: string | null; userId: string | null };

export type StockMovement = typeof stockMovements.$inferSelect;

export type ReverseStockOptions = {
  /** Date of the reversal movements; defaults to the date of each original movement. */
  businessDate?: string;
  /** The user confirmed going below zero (negative stock policy `warn`). */
  confirmNegative?: boolean;
};

type StoreScope = StockContext & { storeId: string };

/** One movement to write; `unitCost` null means "at the current average". */
type Entry = {
  itemId: string;
  movementType: MovementType;
  direction: LineDirection;
  qty: Decimal;
  unitCost: Decimal | null;
  docType: DocType;
  docId: string;
  docLineId: string | null;
  businessDate: string;
  entryVisibility: EntryVisibility;
  reversesMovementId: string | null;
};

type ItemState = WacState & {
  balance: typeof stockBalances.$inferSelect;
  /** False until the item has had a cost, so an inward movement without one is rejected. */
  hasAverage: boolean;
  lastPurchaseRate: string | null;
  lastPurchaseDate: string | null;
  lastSaleDate: string | null;
};

/** The store of the context, which must be a store of the organization. */
async function requireStore(tx: Tx, ctx: StockContext): Promise<StoreScope> {
  if (!ctx.storeId) throw new AppError("INTERNAL", "Stock movements need a store context");
  const [store] = await tx
    .select({ id: stores.id })
    .from(stores)
    .where(and(scopeOrg(stores, ctx), eq(stores.id, ctx.storeId)));
  if (!store) throw new AppError("NOT_FOUND", "Store not found.");
  return { orgId: ctx.orgId, storeId: ctx.storeId, userId: ctx.userId };
}

/** Creates missing balance rows and locks them in item order, so concurrent postings cannot deadlock. */
export async function lockBalances(tx: Tx, scope: { orgId: string; storeId: string }, itemIds: string[]) {
  const ids = [...itemIds].sort();
  await tx
    .insert(stockBalances)
    .values(ids.map((itemId) => ({ orgId: scope.orgId, storeId: scope.storeId, itemId })))
    .onConflictDoNothing();
  return tx
    .select()
    .from(stockBalances)
    .where(and(scopeStore(stockBalances, scope), inArray(stockBalances.itemId, ids)))
    .orderBy(asc(stockBalances.itemId))
    .for("update");
}

/** Items (among `itemIds`) that have had an inward movement in this store. */
async function itemsWithInward(tx: Tx, scope: StoreScope, itemIds: string[]): Promise<Set<string>> {
  if (itemIds.length === 0) return new Set();
  const rows = await tx
    .selectDistinct({ itemId: stockMovements.itemId })
    .from(stockMovements)
    .where(
      and(scopeStore(stockMovements, scope), inArray(stockMovements.itemId, itemIds), gt(stockMovements.qtyIn, "0")),
    );
  return new Set(rows.map((r) => r.itemId));
}

/** Applies the store's negative stock policy to the items that would go below zero. */
async function enforceNegativePolicy(
  tx: Tx,
  scope: StoreScope,
  short: Map<string, { available: Decimal; requested: Decimal }>,
  confirmNegative: boolean,
): Promise<void> {
  const policy = await getSetting(
    { db: tx, orgId: scope.orgId, storeId: scope.storeId },
    "inventory.negative_stock_policy",
  );
  if (policy === "allow" || (policy === "warn" && confirmNegative)) return;

  const names = await tx
    .select({ id: items.id, name: items.name })
    .from(items)
    .where(and(scopeOrg(items, scope), inArray(items.id, [...short.keys()])));
  const nameOf = new Map(names.map((item) => [item.id, item.name]));
  const details: InsufficientStockDetails = {
    canConfirm: policy === "warn",
    items: [...short].map(([itemId, { available, requested }]) => ({
      itemId,
      name: nameOf.get(itemId)!,
      available: available.toFixed(),
      requested: requested.toFixed(),
    })),
  };
  const list = details.items.map((item) => item.name).join(", ");
  throw new AppError(
    "INSUFFICIENT_STOCK",
    policy === "warn" ? `Stock of ${list} will go below zero. Confirm to continue.` : `Not enough stock of ${list}.`,
    { details },
  );
}

/**
 * Locks the balances, computes every movement and checks the negative stock policy, then writes the movements and
 * the new balances. Nothing is written when a check fails.
 */
async function writeEntries(
  tx: Tx,
  scope: StoreScope,
  entries: Entry[],
  confirmNegative: boolean,
): Promise<StockMovement[]> {
  if (entries.length === 0) return [];
  const itemIds = [...new Set(entries.map((e) => e.itemId))];
  const balances = await lockBalances(tx, scope, itemIds);

  const withoutAverage = balances.filter((b) => D(b.avgCost).isZero()).map((b) => b.itemId);
  const needCost = new Set(
    entries.filter((e) => e.direction === "in" && e.unitCost === null).map((entry) => entry.itemId),
  );
  // A zero average can be a real cost (free goods), so check whether anything ever came in.
  const receivedBefore = await itemsWithInward(
    tx,
    scope,
    withoutAverage.filter((id) => needCost.has(id)),
  );

  const states = new Map<string, ItemState>(
    balances.map((balance) => [
      balance.itemId,
      {
        balance,
        qty: D(balance.qtyOnHand),
        avgCost: D(balance.avgCost),
        hasAverage: !D(balance.avgCost).isZero() || receivedBefore.has(balance.itemId),
        lastPurchaseRate: balance.lastPurchaseRate,
        lastPurchaseDate: balance.lastPurchaseDate,
        lastSaleDate: balance.lastSaleDate,
      },
    ]),
  );

  const rows: (typeof stockMovements.$inferInsert)[] = [];
  const outward = new Set<string>();
  for (const entry of entries) {
    const { direction, qty, unitCost: givenCost, ...fields } = entry;
    const state = states.get(entry.itemId)!;
    if (direction === "in" && givenCost === null && !state.hasAverage) {
      throw new AppError("VALIDATION", "Enter the cost: this item has no average cost yet.", {
        details: { itemId: entry.itemId },
      });
    }
    const unitCost = givenCost ?? state.avgCost;
    const next = applyMovement(state, { direction, qty, unitCost, reversal: entry.reversesMovementId !== null });
    state.qty = next.qty;
    state.avgCost = next.avgCost;
    if (direction === "in") state.hasAverage = true;
    else outward.add(entry.itemId);

    if (entry.reversesMovementId === null) {
      // "Last" is by business date, so a back-dated document does not replace a newer one.
      if (
        entry.movementType === "purchase" &&
        (!state.lastPurchaseDate || entry.businessDate >= state.lastPurchaseDate)
      ) {
        state.lastPurchaseDate = entry.businessDate;
        state.lastPurchaseRate = unitCost.toFixed(6);
      }
      if (entry.movementType === "sale" && (!state.lastSaleDate || entry.businessDate > state.lastSaleDate)) {
        state.lastSaleDate = entry.businessDate;
      }
    }

    rows.push({
      ...fields,
      orgId: scope.orgId,
      storeId: scope.storeId,
      qtyIn: direction === "in" ? qty.toFixed(3) : "0",
      qtyOut: direction === "out" ? qty.toFixed(3) : "0",
      unitCost: unitCost.toFixed(6),
      value: movementValue(qty, unitCost).toFixed(2),
      balanceQtyAfter: next.qty.toFixed(3),
      avgCostAfter: next.avgCost.toFixed(6),
      createdBy: scope.userId,
    });
  }

  // The policy applies to the document as a whole: items it leaves below zero, and lower than before.
  const short = [...outward].filter((itemId) => {
    const state = states.get(itemId)!;
    return state.qty.lt(0) && state.qty.lt(state.balance.qtyOnHand);
  });
  if (short.length > 0) {
    await enforceNegativePolicy(
      tx,
      scope,
      new Map(
        short.map((itemId) => [
          itemId,
          {
            available: D(states.get(itemId)!.balance.qtyOnHand),
            requested: entries
              .filter((e) => e.itemId === itemId && e.direction === "out")
              .reduce((total, e) => total.plus(e.qty), D(0)),
          },
        ]),
      ),
      confirmNegative,
    );
  }

  const written = await tx.insert(stockMovements).values(rows).returning();

  for (const [itemId, state] of states) {
    await tx
      .update(stockBalances)
      .set({
        qtyOnHand: state.qty.toFixed(3),
        avgCost: state.avgCost.toFixed(6),
        stockValue: stockValue(state).toFixed(2),
        lastPurchaseRate: state.lastPurchaseRate,
        lastPurchaseDate: state.lastPurchaseDate,
        lastSaleDate: state.lastSaleDate,
        lastMovementAt: sql`now()`,
      })
      .where(and(scopeStore(stockBalances, scope), eq(stockBalances.itemId, itemId)));
  }
  await lockBaseUnits(tx, scope, itemIds);
  return written.sort((a, b) => a.seq - b.seq);
}

/** For items counted in units that do not allow decimals (pieces, bags). */
export const wholeQuantityError = (item: { name: string; unitCode: string }) =>
  new AppError("VALIDATION", `${item.name} is counted in whole ${item.unitCode}. Enter a whole number.`);

/**
 * Writes stock movements of one document in the given order (WAC, balances, negative stock policy). Items with
 * `trackStock` off are skipped. The only way to change stock; call it inside the document's transaction.
 */
export async function recordStockMovements(
  tx: Tx,
  ctx: StockContext,
  movements: MovementInput[],
  options: RecordStockOptions,
): Promise<StockMovement[]> {
  const scope = await requireStore(tx, ctx);
  if (movements.length === 0) return [];
  const itemIds = [...new Set(movements.map((m) => m.itemId.toLowerCase()))];
  const found = await tx
    .select({
      id: items.id,
      name: items.name,
      trackStock: items.trackStock,
      unitCode: units.code,
      allowsDecimal: units.allowsDecimal,
    })
    .from(items)
    .innerJoin(units, eq(units.id, items.baseUnitId))
    .where(and(scopeOrg(items, ctx), inArray(items.id, itemIds)));
  if (found.length !== itemIds.length) throw new AppError("NOT_FOUND", "Item not found.");
  const tracked = new Map(found.filter((item) => item.trackStock).map((item) => [item.id, item]));

  const entries: Entry[] = [];
  for (const movement of movements) {
    const itemId = movement.itemId.toLowerCase();
    const item = tracked.get(itemId);
    if (!item) continue;
    const qty = D(movement.qty).toDecimalPlaces(3);
    if (!qty.gt(0)) throw new AppError("VALIDATION", "The quantity must be more than 0.");
    if (!item.allowsDecimal && !qty.isInteger()) throw wholeQuantityError(item);
    const unitCost = movement.unitCost ? D(movement.unitCost).toDecimalPlaces(6) : null;
    if (unitCost?.lt(0)) throw new AppError("VALIDATION", "The cost cannot be negative.");
    entries.push({
      itemId,
      movementType: movement.movementType,
      direction: INWARD_MOVEMENTS.has(movement.movementType) ? "in" : "out",
      qty,
      unitCost,
      docType: options.docType,
      docId: options.docId,
      docLineId: movement.docLineId ?? null,
      businessDate: options.businessDate,
      entryVisibility: options.entryVisibility,
      reversesMovementId: null,
    });
  }
  return writeEntries(tx, scope, entries, options.confirmNegative ?? false);
}

/** After a cancellation, takes the last purchase and sale info from the documents that are still in force. */
async function refreshLastDates(tx: Tx, scope: StoreScope, itemIds: string[]): Promise<void> {
  const reversal = alias(stockMovements, "reversal");
  const latest = (movementType: MovementType) =>
    tx
      .selectDistinctOn([stockMovements.itemId], {
        itemId: stockMovements.itemId,
        businessDate: stockMovements.businessDate,
        unitCost: stockMovements.unitCost,
      })
      .from(stockMovements)
      .where(
        and(
          scopeStore(stockMovements, scope),
          inArray(stockMovements.itemId, itemIds),
          eq(stockMovements.movementType, movementType),
          isNull(stockMovements.reversesMovementId),
          notExists(tx.select().from(reversal).where(eq(reversal.reversesMovementId, stockMovements.id))),
        ),
      )
      .orderBy(stockMovements.itemId, desc(stockMovements.businessDate), desc(stockMovements.seq));
  const purchases = new Map((await latest("purchase")).map((row) => [row.itemId, row]));
  const sales = new Map((await latest("sale")).map((row) => [row.itemId, row]));
  for (const itemId of itemIds) {
    await tx
      .update(stockBalances)
      .set({
        lastPurchaseRate: purchases.get(itemId)?.unitCost ?? null,
        lastPurchaseDate: purchases.get(itemId)?.businessDate ?? null,
        lastSaleDate: sales.get(itemId)?.businessDate ?? null,
      })
      .where(and(scopeStore(stockBalances, scope), eq(stockBalances.itemId, itemId)));
  }
}

/**
 * Cancels the stock effect of a document: mirrors every movement not yet reversed, at the original unit cost and
 * visibility, newest first. Returns nothing when there is nothing left to reverse.
 */
export async function reverseStockForDocument(
  tx: Tx,
  ctx: StockContext,
  docType: DocType,
  docId: string,
  options: ReverseStockOptions = {},
): Promise<StockMovement[]> {
  const scope = await requireStore(tx, ctx);
  const ofDocument = and(
    scopeStore(stockMovements, scope),
    eq(stockMovements.docType, docType),
    eq(stockMovements.docId, docId),
  );
  const touched = await tx.selectDistinct({ itemId: stockMovements.itemId }).from(stockMovements).where(ofDocument);
  if (touched.length === 0) return [];
  // Read the movements only under the balance locks, so two cancellations cannot both reverse them.
  await lockBalances(
    tx,
    scope,
    touched.map((row) => row.itemId),
  );
  const movements = await tx.select().from(stockMovements).where(ofDocument).orderBy(desc(stockMovements.seq));
  const reversed = new Set(movements.map((m) => m.reversesMovementId));
  const originals = movements.filter((m) => m.reversesMovementId === null && !reversed.has(m.id));

  const entries = originals.map<Entry>((original) => {
    const wasInward = D(original.qtyIn).gt(0);
    return {
      itemId: original.itemId,
      movementType: original.movementType,
      direction: wasInward ? "out" : "in",
      qty: D(wasInward ? original.qtyIn : original.qtyOut),
      unitCost: D(original.unitCost),
      docType: original.docType,
      docId: original.docId,
      docLineId: original.docLineId,
      businessDate: options.businessDate ?? original.businessDate,
      entryVisibility: original.entryVisibility,
      reversesMovementId: original.id,
    };
  });
  const written = await writeEntries(tx, scope, entries, options.confirmNegative ?? false);
  const dated = originals.filter((m) => m.movementType === "purchase" || m.movementType === "sale");
  if (dated.length > 0) await refreshLastDates(tx, scope, [...new Set(dated.map((m) => m.itemId))]);
  return written;
}
