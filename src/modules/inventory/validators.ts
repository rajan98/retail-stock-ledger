// Client-safe input rules of inventory documents, shared by forms and server actions.
import { z } from "zod";
import { QTY_INPUT, RATE_INPUT, decimalString, optionalDecimalString } from "@/core/money/input";
import { ADJUSTMENT_REASONS, COUNT_SCOPES, LINE_DIRECTIONS } from "./types";

const isZeroText = (value: string) => /^0*\.?0*$/.test(value);
const bizDate = z.iso.date("Enter a date");
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);
const docRef = { id: z.uuid(), version: z.number().int().positive() };

// ── Adjustments and opening stock ────────────────────────────────────────────

export const adjustmentLineSchema = z.object({
  itemId: z.uuid("Choose an item"),
  direction: z.enum(LINE_DIRECTIONS),
  qty: decimalString(QTY_INPUT).refine((v) => !isZeroText(v), "Must be more than 0"),
  unitId: z.uuid("Choose a unit"),
  /** Cost per base unit. */
  unitCost: optionalDecimalString(RATE_INPUT),
  notes: optionalText(200),
});
export type AdjustmentLineInput = z.output<typeof adjustmentLineSchema>;

/** Create (no `id`) or update a draft. */
export const adjustmentSchema = z
  .object({
    id: z.uuid().optional(),
    version: z.number().int().positive().optional(),
    adjustmentDate: bizDate,
    reason: z.enum(ADJUSTMENT_REASONS),
    notes: optionalText(500),
    lines: z.array(adjustmentLineSchema).min(1, "Add at least one line").max(500),
  })
  .superRefine((value, ctx) => {
    if (value.reason !== "opening") return;
    value.lines.forEach((line, index) => {
      if (line.direction !== "in") {
        ctx.addIssue({ code: "custom", message: "Opening stock only adds", path: ["lines", index, "direction"] });
      }
      if (line.unitCost === null) {
        ctx.addIssue({ code: "custom", message: "Enter the cost", path: ["lines", index, "unitCost"] });
      }
    });
  });
export type AdjustmentInput = z.output<typeof adjustmentSchema>;

export const adjustmentPostSchema = z.object({ ...docRef, confirmNegative: z.boolean().optional() });
export const adjustmentCancelSchema = z.object({
  ...docRef,
  reason: z.string().trim().min(1, "Enter a reason").max(200),
  /** The reversal may go below zero (negative stock policy `warn`). */
  confirmNegative: z.boolean().optional(),
});
export const adjustmentDeleteSchema = z.object(docRef);
/** Units a document line of one item can be entered in. */
export const itemUnitsSchema = z.object({ itemId: z.uuid() });

// ── Physical counts ──────────────────────────────────────────────────────────

export const countCreateSchema = z
  .object({
    countDate: bizDate,
    scope: z.enum(COUNT_SCOPES),
    scopeRef: z
      .union([z.uuid(), z.literal("")])
      .nullish()
      .transform((v) => v || null),
    itemIds: z.array(z.uuid()).max(2000).optional(),
    notes: optionalText(500),
  })
  .superRefine((value, ctx) => {
    if ((value.scope === "category" || value.scope === "brand") && !value.scopeRef) {
      ctx.addIssue({ code: "custom", message: `Choose a ${value.scope}`, path: ["scopeRef"] });
    }
    if (value.scope === "custom" && !value.itemIds?.length) {
      ctx.addIssue({ code: "custom", message: "Add at least one item", path: ["itemIds"] });
    }
  });
export type CountCreateInput = z.output<typeof countCreateSchema>;

export const countEntriesSchema = z.object({
  countId: z.uuid(),
  entries: z
    .array(z.object({ lineId: z.uuid(), countedQty: optionalDecimalString(QTY_INPUT) }))
    .min(1)
    .max(500),
});
export type CountEntriesInput = z.output<typeof countEntriesSchema>;

export const countPostSchema = z.object({ ...docRef, confirmNegative: z.boolean().optional() });
export const countCancelSchema = z.object({
  ...docRef,
  reason: z.string().trim().min(1, "Enter a reason").max(200),
  /** The reversal may go below zero (negative stock policy `warn`). */
  confirmNegative: z.boolean().optional(),
});
export const countDeleteSchema = z.object(docRef);
