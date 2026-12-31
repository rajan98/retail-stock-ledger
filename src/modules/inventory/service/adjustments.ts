// Stock adjustments and opening stock (spec modules/inventory §2.4-2.5): draft → posted → cancelled.
import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { recordAudit } from "@/core/audit";
import { requirePermission } from "@/core/auth/require-permission";
import type { RequestContext } from "@/core/context";
import { withTransaction, type Tx } from "@/core/db";
import { scopeEntryVisibility, scopeStore } from "@/core/db/scope";
import { assertTransition, DOC_TYPE_LABELS, entryClassFor, type DocType } from "@/core/documents";
import { AppError } from "@/core/errors";
import { D } from "@/core/money";
import { QTY_INPUT } from "@/core/money/input";
import { nextDocumentNumber } from "@/core/numbering";
import { assertDateOpen, assertDocDateAllowed } from "@/core/period-lock";
import { recordStockMovements, reverseStockForDocument } from "../ledger";
import { listItemUnitOptions } from "../queries/adjustments";
import { stockAdjustmentLines, stockAdjustments } from "../schema";
import type { AdjustmentReason } from "../types";
import type { AdjustmentInput, AdjustmentLineInput } from "../validators";

export type AdjustmentRef = { id: string; version: number };

type Adjustment = typeof stockAdjustments.$inferSelect;

const ENTITY = "stock_adjustment";

const docTypeOf = (reason: AdjustmentReason): DocType => (reason === "opening" ? "opening_stock" : "stock_adjustment");

const labelOf = (reason: AdjustmentReason) => DOC_TYPE_LABELS[docTypeOf(reason)];

/** Permission, store and writable view, checked by every mutation. */
function authorizeWrite(ctx: RequestContext) {
  requirePermission(ctx, "stock.adjust");
  if (!ctx.storeId) throw new AppError("INTERNAL", "Stock adjustments need a store context");
  return { storeId: ctx.storeId, entryVisibility: entryClassFor(ctx) };
}

/** The adjustment of this store and view, row-locked until commit. */
async function lockAdjustment(tx: Tx, ctx: RequestContext, id: string): Promise<Adjustment> {
  const [row] = await tx
    .select()
    .from(stockAdjustments)
    .where(
      and(scopeStore(stockAdjustments, ctx), scopeEntryVisibility(stockAdjustments, ctx), eq(stockAdjustments.id, id)),
    )
    .for("update");
  if (!row) throw new AppError("NOT_FOUND", "Stock adjustment not found.");
  return row;
}

function assertVersion(row: Adjustment, version: number) {
  if (row.version !== version) {
    throw new AppError("CONFLICT", "This document was changed by someone else. Reload and try again.");
  }
}

function assertDraft(row: Adjustment) {
  if (row.status !== "draft") assertTransition(row.status, "draft", labelOf(row.reason));
}

type LineValues = Omit<typeof stockAdjustmentLines.$inferInsert, "id" | "adjustmentId" | "lineNo">;

/**
 * Checks the items (of the organization, stock tracked) and units (base or a conversion of the item) and computes
 * factor and base quantity on the server.
 */
async function buildLines(
  tx: Tx,
  ctx: RequestContext,
  reason: AdjustmentReason,
  lines: readonly AdjustmentLineInput[],
): Promise<LineValues[]> {
  const itemsById = await listItemUnitOptions(
    { db: tx, orgId: ctx.orgId },
    lines.map((line) => line.itemId.toLowerCase()),
  );
  return lines.map((line, index) => {
    const at = `Line ${index + 1}`;
    const item = itemsById.get(line.itemId.toLowerCase());
    if (!item) throw new AppError("NOT_FOUND", "Item not found.");
    if (!item.trackStock) throw new AppError("VALIDATION", `${at}: ${item.name} does not track stock.`);
    const unit = item.units.find((u) => u.unitId === line.unitId.toLowerCase());
    if (!unit) throw new AppError("VALIDATION", `${at}: choose a unit of ${item.name}.`);
    const baseQty = D(line.qty).times(unit.factorToBase).toDecimalPlaces(3);
    if (!baseQty.gt(0) || baseQty.gt(QTY_INPUT.max)) {
      throw new AppError("VALIDATION", `${at}: the quantity in the base unit is out of range.`);
    }
    if (reason === "opening" && (line.direction !== "in" || line.unitCost === null)) {
      throw new AppError("VALIDATION", `${at}: opening stock only adds, and needs the cost.`);
    }
    return {
      itemId: line.itemId.toLowerCase(),
      direction: line.direction,
      qty: line.qty,
      unitId: unit.unitId,
      conversionFactor: unit.factorToBase,
      baseQty: baseQty.toFixed(3),
      // Outward lines use the average cost at posting.
      unitCost: line.direction === "in" ? line.unitCost : null,
      notes: line.notes,
    };
  });
}

async function insertLines(tx: Tx, adjustmentId: string, lines: LineValues[]) {
  await tx.insert(stockAdjustmentLines).values(lines.map((line, i) => ({ ...line, adjustmentId, lineNo: i + 1 })));
}

const auditSnapshot = (input: AdjustmentInput, lines: LineValues[]) => ({
  adjustmentDate: input.adjustmentDate,
  reason: input.reason,
  notes: input.notes,
  lines: lines.map(({ itemId, direction, qty, unitId, unitCost }) => ({ itemId, direction, qty, unitId, unitCost })),
});

const lineCountText = (count: number) => `${count} ${count === 1 ? "line" : "lines"}`;

/** Saves a new draft. */
export async function createAdjustment(ctx: RequestContext, input: AdjustmentInput): Promise<AdjustmentRef> {
  const { storeId, entryVisibility } = authorizeWrite(ctx);
  return withTransaction(ctx, async (tx) => {
    await assertDocDateAllowed({ ...ctx, db: tx }, input.adjustmentDate);
    const lines = await buildLines(tx, ctx, input.reason, input.lines);
    const [row] = await tx
      .insert(stockAdjustments)
      .values({
        orgId: ctx.orgId,
        storeId,
        adjustmentDate: input.adjustmentDate,
        reason: input.reason,
        notes: input.notes,
        entryVisibility,
        createdBy: ctx.userId,
        updatedBy: ctx.userId,
      })
      .returning({ id: stockAdjustments.id, version: stockAdjustments.version });
    await insertLines(tx, row!.id, lines);
    await recordAudit(tx, ctx, {
      action: "stock_adjustment.create",
      entityType: ENTITY,
      entityId: row!.id,
      summary: `Saved a draft ${labelOf(input.reason).toLowerCase()} with ${lineCountText(lines.length)}`,
      after: auditSnapshot(input, lines),
      entryVisibility,
    });
    return row!;
  });
}

/** Replaces a draft's header and lines; `CONFLICT` when it changed since `version`. */
export async function updateAdjustment(
  ctx: RequestContext,
  input: AdjustmentInput & AdjustmentRef,
): Promise<AdjustmentRef> {
  authorizeWrite(ctx);
  return withTransaction(ctx, async (tx) => {
    const current = await lockAdjustment(tx, ctx, input.id);
    assertDraft(current);
    assertVersion(current, input.version);
    await assertDocDateAllowed({ ...ctx, db: tx }, input.adjustmentDate);
    const lines = await buildLines(tx, ctx, input.reason, input.lines);
    const version = current.version + 1;
    await tx
      .update(stockAdjustments)
      .set({
        adjustmentDate: input.adjustmentDate,
        reason: input.reason,
        notes: input.notes,
        version,
        updatedBy: ctx.userId,
      })
      .where(and(scopeStore(stockAdjustments, ctx), eq(stockAdjustments.id, current.id)));
    await tx.delete(stockAdjustmentLines).where(eq(stockAdjustmentLines.adjustmentId, current.id));
    await insertLines(tx, current.id, lines);
    await recordAudit(tx, ctx, {
      action: "stock_adjustment.update",
      entityType: ENTITY,
      entityId: current.id,
      summary: `Edited the draft, now ${lineCountText(lines.length)}`,
      after: auditSnapshot(input, lines),
      entryVisibility: current.entryVisibility,
    });
    return { id: current.id, version };
  });
}

/** Removes a draft and its lines. */
export async function deleteAdjustment(ctx: RequestContext, input: AdjustmentRef): Promise<void> {
  authorizeWrite(ctx);
  await withTransaction(ctx, async (tx) => {
    const current = await lockAdjustment(tx, ctx, input.id);
    assertDraft(current);
    assertVersion(current, input.version);
    await tx
      .delete(stockAdjustments)
      .where(and(scopeStore(stockAdjustments, ctx), eq(stockAdjustments.id, current.id)));
    await recordAudit(tx, ctx, {
      action: "stock_adjustment.delete",
      entityType: ENTITY,
      entityId: current.id,
      summary: `Deleted a draft ${labelOf(current.reason).toLowerCase()}`,
      before: { adjustmentDate: current.adjustmentDate, reason: current.reason, notes: current.notes },
      entryVisibility: current.entryVisibility,
    });
  });
}

/**
 * Posts a draft: numbers it and writes the stock movements (opening, adjustment in or out). Without
 * `confirmNegative`, going below zero fails with `INSUFFICIENT_STOCK` when the store's policy warns.
 */
export async function postAdjustment(
  ctx: RequestContext,
  input: AdjustmentRef & { confirmNegative?: boolean },
): Promise<AdjustmentRef & { number: string }> {
  authorizeWrite(ctx);
  return withTransaction(ctx, async (tx) => {
    const current = await lockAdjustment(tx, ctx, input.id);
    const label = labelOf(current.reason);
    assertTransition(current.status, "posted", label);
    assertVersion(current, input.version);
    const date = current.adjustmentDate;
    await assertDocDateAllowed({ ...ctx, db: tx }, date);
    await assertDateOpen(tx, ctx, date);

    const saved = await tx
      .select()
      .from(stockAdjustmentLines)
      .where(eq(stockAdjustmentLines.adjustmentId, current.id))
      .orderBy(asc(stockAdjustmentLines.lineNo));
    if (saved.length === 0) throw new AppError("VALIDATION", "Add at least one line.");
    // Recomputed: a unit conversion may have changed since the draft was saved.
    const lines = await buildLines(tx, ctx, current.reason, saved);
    for (const [index, line] of lines.entries()) {
      const before = saved[index]!;
      if (D(before.baseQty).eq(line.baseQty!) && D(before.conversionFactor).eq(line.conversionFactor!)) continue;
      await tx
        .update(stockAdjustmentLines)
        .set({ conversionFactor: line.conversionFactor, baseQty: line.baseQty })
        .where(eq(stockAdjustmentLines.id, before.id));
    }

    const docType = docTypeOf(current.reason);
    const number = await nextDocumentNumber(tx, ctx, docType, date);
    await recordStockMovements(
      tx,
      ctx,
      lines.map((line, i) => ({
        itemId: line.itemId,
        movementType:
          current.reason === "opening" ? "opening" : line.direction === "in" ? "adjustment_in" : "adjustment_out",
        qty: line.baseQty!,
        unitCost: line.unitCost,
        docLineId: saved[i]!.id,
      })),
      {
        docType,
        docId: current.id,
        businessDate: date,
        entryVisibility: current.entryVisibility,
        confirmNegative: input.confirmNegative,
      },
    );
    const version = current.version + 1;
    await tx
      .update(stockAdjustments)
      .set({
        status: "posted",
        docNumber: number,
        postedAt: new Date(),
        postedBy: ctx.userId,
        version,
        updatedBy: ctx.userId,
      })
      .where(and(scopeStore(stockAdjustments, ctx), eq(stockAdjustments.id, current.id)));
    await recordAudit(tx, ctx, {
      action: "stock_adjustment.post",
      entityType: ENTITY,
      entityId: current.id,
      summary: `Posted ${label.toLowerCase()} ${number}`,
      after: { docNumber: number, confirmNegative: input.confirmNegative ?? false },
      entryVisibility: current.entryVisibility,
    });
    return { id: current.id, version, number };
  });
}

/** Cancels a posted adjustment by reversing its stock movements on their original date. */
export async function cancelAdjustment(
  ctx: RequestContext,
  input: AdjustmentRef & { reason: string; confirmNegative?: boolean },
): Promise<void> {
  authorizeWrite(ctx);
  await withTransaction(ctx, async (tx) => {
    const current = await lockAdjustment(tx, ctx, input.id);
    const label = labelOf(current.reason);
    assertTransition(current.status, "cancelled", label);
    assertVersion(current, input.version);
    await assertDateOpen(tx, ctx, current.adjustmentDate);
    await reverseStockForDocument(tx, ctx, docTypeOf(current.reason), current.id, {
      confirmNegative: input.confirmNegative,
    });
    await tx
      .update(stockAdjustments)
      .set({
        status: "cancelled",
        cancelledAt: new Date(),
        cancelledBy: ctx.userId,
        cancelReason: input.reason,
        version: current.version + 1,
        updatedBy: ctx.userId,
      })
      .where(and(scopeStore(stockAdjustments, ctx), eq(stockAdjustments.id, current.id)));
    await recordAudit(tx, ctx, {
      action: "stock_adjustment.cancel",
      entityType: ENTITY,
      entityId: current.id,
      summary: `Cancelled ${label.toLowerCase()} ${current.docNumber}: ${input.reason}`,
      entryVisibility: current.entryVisibility,
    });
  });
}
