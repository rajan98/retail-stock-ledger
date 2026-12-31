// Client-safe input rules of suppliers, customers and opening balances.
import { z } from "zod";
import { MONEY_INPUT, decimalString, optionalDecimalString } from "@/core/money/input";
import {
  businessDate,
  isZeroText,
  optionalEmail,
  optionalGstin,
  optionalMatching,
  optionalPhone,
  optionalText,
  requiredText,
} from "@/core/validation/fields";
import { GST_STATES } from "@/core/tenancy/types";
import { NAMED_CUSTOMER_TYPES, OPENING_DIRECTIONS, PARTY_TYPES } from "./types";

const PAN_PATTERN = /^[A-Z]{5}\d{4}[A-Z]$/;

const optionalState = optionalMatching((v) => v in GST_STATES, "Choose a state");
const optionalDays = z
  .union([z.string(), z.number()])
  .nullish()
  .transform((v) => (v === "" || v === null || v === undefined ? null : Number(v)))
  .refine((v) => v === null || (Number.isInteger(v) && v >= 0 && v <= 365), "Enter 0 to 365 days");

const version = z.number().int().positive();

/** The state follows the GSTIN, when one is given. */
function checkState(value: { gstin: string | null; stateCode: string | null }, ctx: z.RefinementCtx) {
  if (value.gstin && value.stateCode && value.stateCode !== value.gstin.slice(0, 2)) {
    ctx.addIssue({ code: "custom", path: ["stateCode"], message: "State does not match the GSTIN" });
  }
}
const withState = <T extends { gstin: string | null; stateCode: string | null }>(value: T): T => ({
  ...value,
  stateCode: value.stateCode ?? value.gstin?.slice(0, 2) ?? null,
});

// ── Suppliers ────────────────────────────────────────────────────────────────

const supplierShape = {
  name: requiredText(160),
  contactPerson: optionalText(120),
  phone: optionalPhone,
  altPhone: optionalPhone,
  email: optionalEmail,
  gstin: optionalGstin,
  pan: optionalMatching(
    (v) => PAN_PATTERN.test(v),
    "Enter a 10-character PAN",
    (v) => v.toUpperCase(),
  ),
  stateCode: optionalState,
  address: optionalText(500),
  paymentTermsDays: optionalDays,
  leadTimeDays: optionalDays,
  notes: optionalText(1000),
};

export const supplierSchema = z.object(supplierShape).superRefine(checkState).transform(withState);
export type SupplierInput = z.output<typeof supplierSchema>;
export const supplierUpdateSchema = z
  .object({ ...supplierShape, id: z.uuid(), version, isActive: z.boolean() })
  .superRefine(checkState)
  .transform(withState);
export type SupplierUpdateInput = z.output<typeof supplierUpdateSchema>;

// ── Customers ────────────────────────────────────────────────────────────────

const customerShape = {
  name: requiredText(160),
  phone: optionalPhone,
  altPhone: optionalPhone,
  email: optionalEmail,
  customerType: z.enum(NAMED_CUSTOMER_TYPES),
  gstin: optionalGstin,
  stateCode: optionalState,
  address: optionalText(500),
  creditEnabled: z.boolean(),
  creditLimit: optionalDecimalString(MONEY_INPUT),
  notes: optionalText(1000),
};

export const customerSchema = z.object(customerShape).superRefine(checkState).transform(withState);
export type CustomerInput = z.output<typeof customerSchema>;
export const customerUpdateSchema = z
  .object({ ...customerShape, id: z.uuid(), version, isActive: z.boolean() })
  .superRefine(checkState)
  .transform(withState);
export type CustomerUpdateInput = z.output<typeof customerUpdateSchema>;

/** The walk-in customer's display name is the only editable field. */
export const walkInUpdateSchema = z.object({ name: requiredText(160), version });

export const quickCustomerSchema = z.object({ name: requiredText(160), phone: optionalPhone });
export type QuickCustomerInput = z.output<typeof quickCustomerSchema>;

export const quickSupplierSchema = quickCustomerSchema;
export type QuickSupplierInput = QuickCustomerInput;

export const partySearchSchema = z.object({ query: z.string().trim().max(100) });

/** Activate or deactivate a supplier or customer. */
export const partyActiveSchema = z.object({ id: z.uuid(), isActive: z.boolean() });
export type PartyActiveInput = z.output<typeof partyActiveSchema>;

// ── Opening balances ─────────────────────────────────────────────────────────

export const openingBalanceSchema = z
  .object({
    partyType: z.enum(PARTY_TYPES),
    partyId: z.uuid("Choose a party"),
    asOfDate: businessDate,
    direction: z.enum(OPENING_DIRECTIONS),
    amount: decimalString(MONEY_INPUT).refine((v) => !isZeroText(v), "Must be more than 0"),
    notes: optionalText(500),
  })
  .superRefine(({ partyType, direction }, ctx) => {
    if (direction !== "advance" && (direction === "payable") !== (partyType === "supplier")) {
      ctx.addIssue({ code: "custom", path: ["direction"], message: "Suppliers are payable, customers receivable" });
    }
  });
export type OpeningBalanceInput = z.output<typeof openingBalanceSchema>;

export const openingBalancesSchema = z.object({ rows: z.array(openingBalanceSchema).min(1).max(500) });
export type OpeningBalancesInput = z.output<typeof openingBalancesSchema>;

export const openingBalanceCancelSchema = z.object({ id: z.uuid(), version, reason: requiredText(200) });
