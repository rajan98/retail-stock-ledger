// Client-safe input rules of the catalog, shared by forms and server actions.
import { z } from "zod";
import {
  FACTOR_INPUT,
  MONEY_INPUT,
  PCT_INPUT,
  QTY_INPUT,
  RATE_INPUT,
  decimalString,
  optionalDecimalString,
} from "@/core/money/input";

const name = z.string().trim().min(1, "Required").max(120);
// Pattern-checked by the decimal rules; "0", "0.00" and ".0" are zero.
const isZeroText = (value: string) => /^0*\.?0*$/.test(value);
/** Version of the saved store pricing the form started from; 0 when the store had none. */
const pricingVersion = z.number().int().min(0);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);
const optionalId = z
  .union([z.uuid(), z.literal("")])
  .nullish()
  .transform((v) => v || null);

// ── Masters ──────────────────────────────────────────────────────────────────

export const brandSchema = z.object({ name });
export const brandUpdateSchema = brandSchema.extend({ id: z.uuid(), isActive: z.boolean() });

export const categorySchema = z.object({
  name,
  parentId: optionalId,
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
  defaultGstRate: optionalDecimalString(PCT_INPUT),
});
export const categoryUpdateSchema = categorySchema.extend({ id: z.uuid(), isActive: z.boolean() });

export const itemGroupSchema = z.object({ name, brandId: optionalId, categoryId: optionalId });
export const itemGroupUpdateSchema = itemGroupSchema.extend({ id: z.uuid(), isActive: z.boolean() });

export const unitSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{1,8}$/, "Use 1 to 8 letters or numbers"),
  name,
  allowsDecimal: z.boolean(),
});
export const unitUpdateSchema = unitSchema.extend({ id: z.uuid(), isActive: z.boolean() });

// ── Items ────────────────────────────────────────────────────────────────────

const itemShape = {
  sku: z
    .string()
    .trim()
    .max(40)
    .regex(/^[A-Za-z0-9._/-]*$/, "Use letters, numbers, . _ / -")
    .nullish()
    .transform((v) => v || null),
  name: z.string().trim().min(1, "Required").max(200),
  brandId: optionalId,
  categoryId: optionalId,
  itemGroupId: optionalId,
  shade: optionalText(80),
  packSize: optionalDecimalString(QTY_INPUT).refine((v) => v === null || !isZeroText(v), "Must be more than 0"),
  packUnitId: optionalId,
  baseUnitId: z.uuid("Choose a unit"),
  hsnCode: z
    .string()
    .trim()
    .regex(/^(\d{4,8})?$/, "Enter a 4 to 8 digit HSN code")
    .nullish()
    .transform((v) => v || null),
  /** Blank takes the category's default rate, else `DEFAULT_GST_RATE`. */
  gstRate: optionalDecimalString(PCT_INPUT),
  mrp: optionalDecimalString(MONEY_INPUT),
  trackStock: z.boolean(),
  description: optionalText(1000),
};

export const itemCreateSchema = z.object(itemShape);
export type ItemCreateInput = z.output<typeof itemCreateSchema>;
export const itemUpdateSchema = z.object({ ...itemShape, id: z.uuid(), version: z.number().int().positive() });
export type ItemUpdateInput = z.output<typeof itemUpdateSchema>;
export const itemActiveSchema = z.object({ id: z.uuid(), isActive: z.boolean() });

export const unitConversionSchema = z.object({
  itemId: z.uuid(),
  unitId: z.uuid("Choose a unit"),
  factorToBase: decimalString(FACTOR_INPUT).refine((v) => !isZeroText(v), "Must be more than 0"),
  isPurchaseDefault: z.boolean(),
  isSaleDefault: z.boolean(),
});
export type UnitConversionInput = z.output<typeof unitConversionSchema>;
export const unitConversionRemoveSchema = z.object({ itemId: z.uuid(), id: z.uuid() });

// ── Store pricing ────────────────────────────────────────────────────────────

const storeItemShape = {
  sellingPrice: optionalDecimalString(RATE_INPUT),
  priceIncludesTax: z.boolean(),
  minSellingPrice: optionalDecimalString(RATE_INPUT),
  reorderLevel: optionalDecimalString(QTY_INPUT),
  reorderQty: optionalDecimalString(QTY_INPUT),
  rackLocation: optionalText(40),
  isListed: z.boolean(),
};

export const storeItemSchema = z.object({ itemId: z.uuid(), version: pricingVersion, ...storeItemShape });
export type StoreItemInput = z.output<typeof storeItemSchema>;

export const bulkPricingSchema = z.object({
  rows: z
    .array(
      z.object({
        itemId: z.uuid(),
        version: pricingVersion,
        sellingPrice: optionalDecimalString(RATE_INPUT),
        reorderLevel: optionalDecimalString(QTY_INPUT),
      }),
    )
    .min(1)
    .max(500),
});
export type BulkPricingInput = z.output<typeof bulkPricingSchema>;

// ── Aliases and search ───────────────────────────────────────────────────────

export const aliasSchema = z.object({ itemId: z.uuid(), alias: z.string().trim().min(1, "Required").max(200) });
export const aliasRemoveSchema = z.object({ itemId: z.uuid(), id: z.uuid() });
export const itemSearchSchema = z.object({
  query: z.string().trim().max(200),
  limit: z.number().int().min(1).max(50).optional(),
});
