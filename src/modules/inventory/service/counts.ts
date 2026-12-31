// Physical stock counts: create (snapshot) → enter quantities → post the differences → cancel (spec modules/inventory §2.6).
import "server-only";
import { and, asc, eq, gt, inArray, isNotNull, ne, sql, type SQL } from "drizzle-orm";
import type { z } from "zod";
import { recordAudit } from "@/core/audit";
import { requireLedgerAccess } from "@/core/auth/ledger-access";
import { requirePermission } from "@/core/auth/require-permission";
import type { RequestContext } from "@/core/context";
import { withTransaction, type Tx } from "@/core/db";
import { brands, categories, items, units } from "@/core/db/schema";
import { scopeOrg, scopeStore } from "@/core/db/scope";
import { assertTransition, DOC_TYPE_LABELS, entryClassFor } from "@/core/documents";
import { assertDocumentVersion, lockStoreDocument, updateStoreDocument } from "@/core/documents/store-document";
import { AppError } from "@/core/errors";
import { D } from "@/core/money";
import { nextDocumentNumber } from "@/core/numbering";
import { assertDateOpen, assertDocDateAllowed } from "@/core/period-lock";
import { categoryTree } from "@/modules/catalog";
import { lockBalances, recordStockMovements, reverseStockForDocument, wholeQuantityError } from "../ledger";
import { getStockOnHand } from "../queries/balances";
import { stockBalances, stockCountLines, stockCounts, stockMovements } from "../schema";
import type { MovementInput } from "../types";
import type {
  countCancelSchema,
  countDeleteSchema,
  CountCreateInput,
  CountEntriesInput,
  countPostSchema,
} from "../validators";

type CountRow = typeof stockCounts.$inferSelect;

const ENTITY = "stock_count";
const INSERT_CHUNK = 1000;

/**
 * Cost per base unit of a surplus: the average, else the last purchase rate, else 0 (an item never costed).
 * Shortages always go out at the average.
 */
export function surplusUnitCost(balance: { avgCost: string; lastPurchaseRate: string | null } | undefined): string {
  if (balance && D(balance.avgCost).gt(0)) return balance.avgCost;
  return balance?.lastPurchaseRate ?? "0";
}

/** The tracked, active items of the count's scope with their on-hand quantity, read in one statement. */
async function scopedItems(tx: Tx, ctx: RequestContext, input: CountCreateInput) {
  let filter: SQL | undefined;
  if (input.scope === "category") {
    const [category] = await tx
      .select({ id: categories.id })
      .from(categories)
      .where(and(scopeOrg(categories, ctx), eq(categories.id, input.scopeRef!)));
    if (!category) throw new AppError("NOT_FOUND", "Category not found.");
    filter = inArray(items.categoryId, await categoryTree({ ...ctx, db: tx }, category.id));
  } else if (input.scope === "brand") {
    const [brand] = await tx
      .select({ id: brands.id })
      .from(brands)
      .where(and(scopeOrg(brands, ctx), eq(brands.id, input.scopeRef!)));
    if (!brand) throw new AppError("NOT_FOUND", "Brand not found.");
    filter = eq(items.brandId, brand.id);
  } else if (input.scope === "custom") {
    filter = inArray(items.id, input.itemIds!);
  }
  const found = await tx
    .select({ itemId: items.id, systemQty: sql<string>`coalesce(${stockBalances.qtyOnHand}, 0)` })
    .from(items)
    .leftJoin(stockBalances, and(eq(stockBalances.itemId, items.id), scopeStore(stockBalances, ctx)))
    .where(and(scopeOrg(items, ctx), eq(items.trackStock, true), eq(items.isActive, true), filter));
  if (input.scope === "custom" && found.length !== new Set(input.itemIds!.map((id) => id.toLowerCase())).size) {
    throw new AppError("VALIDATION", "Some chosen items are inactive or their stock is not tracked.");
  }
  if (found.length === 0) throw new AppError("VALIDATION", "There are no stock items to count in this selection.");
  return found;
}

const lockCount = (tx: Tx, ctx: RequestContext, id: string): Promise<CountRow> =>
  lockStoreDocument(tx, stockCounts, ctx, id, "Stock count");

const updateCount = (tx: Tx, ctx: RequestContext, count: CountRow, values: Partial<typeof stockCounts.$inferInsert>) =>
  updateStoreDocument(tx, stockCounts, ctx, count, values);

/**
 * Refuses lines that another count has corrected since they were counted, so one shortage is not applied twice, and
 * lines of items that stopped tracking stock. Call with the balances locked.
 */
async function assertDifferencesApply(tx: Tx, ctx: RequestContext, count: CountRow, lineIds: string[]) {
  const untracked = await tx
    .select({ name: items.name })
    .from(stockCountLines)
    .innerJoin(items, eq(items.id, stockCountLines.itemId))
    .where(and(inArray(stockCountLines.id, lineIds), eq(items.trackStock, false)));
  if (untracked.length > 0) {
    throw new AppError(
      "VALIDATION",
      `Stock is no longer tracked for ${untracked.map((i) => i.name).join(", ")}. Clear the counted quantity first.`,
    );
  }
  const corrected = await tx
    .selectDistinct({ name: items.name })
    .from(stockCountLines)
    .innerJoin(items, eq(items.id, stockCountLines.itemId))
    .innerJoin(
      stockMovements,
      and(
        scopeStore(stockMovements, ctx),
        eq(stockMovements.itemId, stockCountLines.itemId),
        inArray(stockMovements.movementType, ["count_in", "count_out"]),
        ne(stockMovements.docId, count.id),
        gt(stockMovements.createdAt, stockCountLines.countedAt),
      ),
    )
    .where(inArray(stockCountLines.id, lineIds));
  if (corrected.length > 0) {
    throw new AppError(
      "CONFLICT",
      `Another count changed ${corrected.map((i) => i.name).join(", ")} after you counted. ` +
        "Clear those quantities and count them again.",
    );
  }
}

const audit = (tx: Tx, ctx: RequestContext, count: CountRow, verb: string, summary: string, after?: unknown) =>
  recordAudit(tx, ctx, {
    action: `${ENTITY}.${verb}`,
    entityType: ENTITY,
    entityId: count.id,
    summary,
    after,
    storeId: count.storeId,
    entryVisibility: count.entryVisibility,
  });

/** Starts a draft count and snapshots the on-hand quantity of every item in its scope. Needs `stock.adjust`. */
export async function createCount(ctx: RequestContext, input: CountCreateInput): Promise<{ id: string }> {
  requirePermission(ctx, "stock.adjust");
  const entryVisibility = entryClassFor(ctx);
  return withTransaction(ctx, async (tx) => {
    await assertDocDateAllowed({ ...ctx, db: tx }, input.countDate);
    const scoped = await scopedItems(tx, ctx, input);
    const [count] = await tx
      .insert(stockCounts)
      .values({
        orgId: ctx.orgId,
        storeId: ctx.storeId!,
        countDate: input.countDate,
        scope: input.scope,
        scopeRef: input.scope === "category" || input.scope === "brand" ? input.scopeRef : null,
        notes: input.notes,
        entryVisibility,
        createdBy: ctx.userId,
        updatedBy: ctx.userId,
      })
      .returning();
    for (let at = 0; at < scoped.length; at += INSERT_CHUNK) {
      await tx
        .insert(stockCountLines)
        .values(scoped.slice(at, at + INSERT_CHUNK).map((line) => ({ countId: count!.id, ...line })));
    }
    await audit(tx, ctx, count!, "create", `Started a stock count of ${scoped.length} items`, {
      countDate: input.countDate,
      scope: input.scope,
    });
    return { id: count!.id };
  });
}

/**
 * Saves counted quantities of a draft (null clears one). Each saved entry records the on-hand quantity at this moment
 * as the expected one, so later sales do not distort the difference. Needs `stock.count`.
 */
export async function saveCountEntries(ctx: RequestContext, input: CountEntriesInput): Promise<{ saved: number }> {
  requirePermission(ctx, "stock.count");
  entryClassFor(ctx);
  return withTransaction(ctx, async (tx) => {
    const count = await lockCount(tx, ctx, input.countId);
    if (count.status !== "draft") {
      throw new AppError("INVALID_STATE", "Quantities can only be entered while the count is a draft.");
    }
    const entries = new Map(input.entries.map((entry) => [entry.lineId.toLowerCase(), entry.countedQty]));
    const lines = await tx
      .select({
        id: stockCountLines.id,
        itemId: stockCountLines.itemId,
        name: items.name,
        unitCode: units.code,
        allowsDecimal: units.allowsDecimal,
      })
      .from(stockCountLines)
      .innerJoin(items, eq(items.id, stockCountLines.itemId))
      .innerJoin(units, eq(units.id, items.baseUnitId))
      .where(and(eq(stockCountLines.countId, count.id), inArray(stockCountLines.id, [...entries.keys()])));
    if (lines.length !== entries.size) throw new AppError("NOT_FOUND", "Count line not found.");
    for (const line of lines) {
      const counted = entries.get(line.id);
      if (counted && !line.allowsDecimal && !D(counted).isInteger()) throw wholeQuantityError(line);
    }

    const onHand = await getStockOnHand(
      { ...ctx, db: tx },
      lines.map((line) => line.itemId),
    );
    const now = sql`now()`;
    for (const line of lines) {
      const counted = entries.get(line.id)!;
      const expected = counted === null ? null : (onHand.get(line.itemId)?.qtyOnHand ?? "0");
      await tx
        .update(stockCountLines)
        .set({
          countedQty: counted,
          expectedQty: expected,
          differenceQty: counted === null ? null : D(counted).minus(expected!).toFixed(3),
          countedBy: counted === null ? null : ctx.userId,
          countedAt: counted === null ? null : now,
        })
        .where(eq(stockCountLines.id, line.id));
    }
    await updateCount(tx, ctx, count, {});
    await audit(tx, ctx, count, "enter", `Entered ${lines.length} counted quantities`);
    return { saved: lines.length };
  });
}

/**
 * Posts a draft count: one `count_in` / `count_out` movement per difference; uncounted lines do not change stock.
 * Needs `stock.adjust`; `confirmNegative` accepts going below zero under the `warn` policy.
 */
export async function postCount(
  ctx: RequestContext,
  input: z.output<typeof countPostSchema>,
): Promise<{ docNumber: string }> {
  requirePermission(ctx, "stock.adjust");
  entryClassFor(ctx);
  return withTransaction(ctx, async (tx) => {
    const count = await lockCount(tx, ctx, input.id);
    assertTransition(count.status, "posted", DOC_TYPE_LABELS.stock_count);
    assertDocumentVersion(count, input.version);
    await requireLedgerAccess(tx, ctx, count.entryVisibility);
    await assertDateOpen(tx, ctx, count.countDate);
    await assertDocDateAllowed({ ...ctx, db: tx }, count.countDate);

    const counted = await tx
      .select()
      .from(stockCountLines)
      .where(and(eq(stockCountLines.countId, count.id), isNotNull(stockCountLines.countedQty)))
      .orderBy(asc(stockCountLines.itemId));
    if (counted.length === 0) throw new AppError("VALIDATION", "Enter at least one counted quantity first.");
    const changed = counted.filter((line) => !D(line.differenceQty!).isZero());
    if (changed.length > 0) {
      await lockBalances(
        tx,
        { orgId: ctx.orgId, storeId: ctx.storeId! },
        changed.map((line) => line.itemId),
      );
      await assertDifferencesApply(
        tx,
        ctx,
        count,
        changed.map((line) => line.id),
      );
    }

    const balances = changed.length
      ? await tx
          .select({
            itemId: stockBalances.itemId,
            avgCost: stockBalances.avgCost,
            lastPurchaseRate: stockBalances.lastPurchaseRate,
          })
          .from(stockBalances)
          .where(
            and(
              scopeStore(stockBalances, ctx),
              inArray(
                stockBalances.itemId,
                changed.map((line) => line.itemId),
              ),
            ),
          )
      : [];
    const balanceOf = new Map(balances.map((balance) => [balance.itemId, balance]));
    const movements = changed.map<MovementInput>((line) => {
      const difference = D(line.differenceQty!);
      const balance = balanceOf.get(line.itemId);
      const surplus = difference.gt(0);
      return {
        itemId: line.itemId,
        movementType: surplus ? "count_in" : "count_out",
        qty: difference.abs().toFixed(3),
        // Null takes the current average under the balance lock; only an uncosted surplus needs a cost.
        unitCost: surplus && !(balance && D(balance.avgCost).gt(0)) ? surplusUnitCost(balance) : null,
        docLineId: line.id,
      };
    });

    const docNumber = await nextDocumentNumber(tx, ctx, "stock_count", count.countDate);
    const written = await recordStockMovements(tx, ctx, movements, {
      docType: "stock_count",
      docId: count.id,
      businessDate: count.countDate,
      entryVisibility: count.entryVisibility,
      confirmNegative: input.confirmNegative,
    });
    for (const movement of written) {
      await tx
        .update(stockCountLines)
        .set({ unitCost: movement.unitCost })
        .where(eq(stockCountLines.id, movement.docLineId!));
    }
    await updateCount(tx, ctx, count, {
      status: "posted",
      docNumber,
      postedAt: new Date(),
      postedBy: ctx.userId,
    });
    await audit(tx, ctx, count, "post", `Posted stock count ${docNumber} with ${written.length} differences`, {
      docNumber,
      counted: counted.length,
    });
    return { docNumber };
  });
}

/**
 * Cancels a posted count by reversing its movements. Needs `stock.adjust`; `confirmNegative` accepts going below zero
 * under the `warn` policy.
 */
export async function cancelCount(ctx: RequestContext, input: z.output<typeof countCancelSchema>): Promise<void> {
  requirePermission(ctx, "stock.adjust");
  entryClassFor(ctx);
  await withTransaction(ctx, async (tx) => {
    const count = await lockCount(tx, ctx, input.id);
    assertTransition(count.status, "cancelled", DOC_TYPE_LABELS.stock_count);
    assertDocumentVersion(count, input.version);
    await requireLedgerAccess(tx, ctx, count.entryVisibility);
    await assertDateOpen(tx, ctx, count.countDate);
    await reverseStockForDocument(tx, ctx, "stock_count", count.id, { confirmNegative: input.confirmNegative });
    await updateCount(tx, ctx, count, {
      status: "cancelled",
      cancelledAt: new Date(),
      cancelledBy: ctx.userId,
      cancelReason: input.reason,
    });
    await audit(tx, ctx, count, "cancel", `Cancelled stock count ${count.docNumber}: ${input.reason}`);
  });
}

/** Deletes a draft count with its lines. Needs `stock.adjust`. */
export async function deleteCount(ctx: RequestContext, input: z.output<typeof countDeleteSchema>): Promise<void> {
  requirePermission(ctx, "stock.adjust");
  entryClassFor(ctx);
  await withTransaction(ctx, async (tx) => {
    const count = await lockCount(tx, ctx, input.id);
    if (count.status !== "draft") throw new AppError("INVALID_STATE", "Only a draft stock count can be deleted.");
    assertDocumentVersion(count, input.version);
    await tx.delete(stockCounts).where(and(scopeStore(stockCounts, ctx), eq(stockCounts.id, count.id)));
    await audit(tx, ctx, count, "delete", `Deleted the draft stock count of ${count.countDate}`);
  });
}
