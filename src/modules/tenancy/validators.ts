// Input schemas of the tenancy module. Client-safe: forms and server actions validate with the same rules.
// Optional text fields accept "" (empty form field) and become null.
import { z } from "zod";
import { emailSchema, passwordSchema } from "@/core/auth/password";
import { ENTITLEMENT_KEYS, ENTITLEMENTS, type Entitlements } from "@/core/entitlements/registry";
import { SETTING_KEYS, SETTINGS } from "@/core/settings/registry";
import {
  GST_REGISTRATION_TYPES,
  MEMBERSHIP_STATUSES,
  ORG_ROLES,
  ORG_SLUG_PATTERN,
  ORG_STATUSES,
  STORE_CODE_PATTERN,
  type GstRegistrationType,
  type OrgRole,
} from "@/core/tenancy/types";
import { GST_STATES, RESERVED_ORG_SLUGS, RESERVED_STORE_CODES } from "./types";

export const GSTIN_PATTERN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const DOC_PREFIX_PATTERN = /^[A-Z0-9]{1,6}$/;
const PHONE_PATTERN = /^\+?[0-9][0-9 -]{5,18}[0-9]$/;
const PINCODE_PATTERN = /^[1-9][0-9]{5}$/;
const UPI_PATTERN = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,63}$/;

const requiredText = (max: number, message = "Required") => z.string().trim().min(1, message).max(max);

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);

const optionalMatching = (
  test: (value: string) => boolean,
  message: string,
  normalize: (value: string) => string = (v) => v,
) =>
  z
    .string()
    .trim()
    .max(254)
    .nullish()
    .transform((v) => (v ? normalize(v) : null))
    .refine((v) => v === null || test(v), message);

const optionalGstin = optionalMatching(
  (v) => GSTIN_PATTERN.test(v) && v.slice(0, 2) in GST_STATES,
  "Enter a valid 15-character GSTIN",
  (v) => v.toUpperCase(),
);
const optionalPhone = optionalMatching((v) => PHONE_PATTERN.test(v), "Enter a valid phone number");
const optionalEmail = optionalMatching(
  (v) => z.email().safeParse(v).success,
  "Enter a valid email",
  (v) => v.toLowerCase(),
);

function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** URL slug derived from an organization name. */
export function slugFromName(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 50)
    .replace(/^-+|-+$/g, "");
  return slug || "org";
}

// ── Organizations ────────────────────────────────────────────────────────────

const organizationShape = {
  name: requiredText(120),
  legalName: optionalText(160),
  gstin: optionalGstin,
  phone: optionalPhone,
  email: optionalEmail,
  address: optionalText(500),
  /** Platform notes; ignored unless the super admin saves. Omitted leaves them unchanged. */
  notes: z
    .string()
    .trim()
    .max(2000)
    .nullish()
    .transform((v) => (v === undefined ? undefined : v || null)),
};

export const organizationUpdateSchema = z.object(organizationShape);
export type OrganizationUpdateInput = z.output<typeof organizationUpdateSchema>;

const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .optional()
  .transform((v) => v || undefined)
  .refine(
    (v) => v === undefined || (ORG_SLUG_PATTERN.test(v) && !RESERVED_ORG_SLUGS.includes(v)),
    "Use lowercase letters, numbers and hyphens (some words are reserved)",
  );

/** `yyyy-MM-dd` from a date input, stored as the end of that day in India. */
const trialEndsAtSchema = z
  .string()
  .trim()
  .nullish()
  .transform((v) => v || null)
  .pipe(z.iso.date("Enter a date").nullable())
  .transform((v) => (v ? new Date(`${v}T23:59:59+05:30`) : null));

const requireTrialEnd = (value: { status: string; trialEndsAt: Date | null }, ctx: z.RefinementCtx) => {
  if (value.status === "trial" && !value.trialEndsAt) {
    ctx.addIssue({ code: "custom", path: ["trialEndsAt"], message: "Set the trial end date" });
  }
};

export const organizationStatusSchema = z
  .object({
    status: z.enum(ORG_STATUSES),
    reason: z.string().trim().min(3, "Give a reason").max(500),
    trialEndsAt: trialEndsAtSchema,
  })
  .superRefine(requireTrialEnd);
export type OrganizationStatusInput = z.output<typeof organizationStatusSchema>;

// ── Entitlements ─────────────────────────────────────────────────────────────

/**
 * Entitlement values as a list (keys contain dots, which form libraries read as nesting).
 * Output is a `Partial<Entitlements>` record. Int values may arrive as digit strings.
 */
const entitlementListSchema = z
  .array(z.object({ key: z.enum(ENTITLEMENT_KEYS), value: z.union([z.boolean(), z.number(), z.string()]) }))
  .max(ENTITLEMENT_KEYS.length * 2)
  .transform((items, ctx) => {
    const result: Record<string, number | boolean> = {};
    items.forEach(({ key, value }, index) => {
      const definition = ENTITLEMENTS[key];
      const fail = (message: string) => ctx.addIssue({ code: "custom", path: [index, "value"], message });
      if (definition.type === "bool") {
        if (typeof value === "boolean") result[key] = value;
        else fail("Choose on or off");
        return;
      }
      const min = key === "users.max" ? 1 : 0; // the owner counts as a user
      const int = typeof value === "string" && /^\d+$/.test(value.trim()) ? Number(value) : value;
      if (typeof int !== "number" || !Number.isInteger(int) || int < min || int > 1_000_000) {
        fail(`Enter a whole number of at least ${min}`);
        return;
      }
      result[key] = int;
    });
    return result as Partial<Entitlements>;
  });

export const entitlementsUpdateSchema = z.object({ entitlements: entitlementListSchema });
export type EntitlementsUpdateInput = z.output<typeof entitlementsUpdateSchema>;

// ── Stores ───────────────────────────────────────────────────────────────────

const storeShape = {
  code: z
    .string()
    .trim()
    .toLowerCase()
    .regex(STORE_CODE_PATTERN, "Use up to 32 lowercase letters, numbers and hyphens")
    .refine((v) => !RESERVED_STORE_CODES.includes(v), "This code is reserved"),
  name: requiredText(120),
  legalName: optionalText(160),
  gstRegistrationType: z.enum(GST_REGISTRATION_TYPES),
  gstin: optionalGstin,
  stateCode: optionalMatching((v) => v in GST_STATES, "Choose a state"),
  addressLine1: optionalText(200),
  addressLine2: optionalText(200),
  city: optionalText(80),
  pincode: optionalMatching((v) => PINCODE_PATTERN.test(v), "Enter a 6-digit PIN code"),
  phone: optionalPhone,
  email: optionalEmail,
  timezone: z
    .string()
    .trim()
    .optional()
    .transform((v) => v || "Asia/Kolkata")
    .refine(isTimeZone, "Unknown time zone"),
  docPrefix: z.string().trim().toUpperCase().regex(DOC_PREFIX_PATTERN, "Use 1 to 6 letters or numbers"),
  invoiceFooter: optionalText(500),
  bankDetails: optionalText(500),
  upiId: optionalMatching((v) => UPI_PATTERN.test(v), "Enter a UPI id like name@bank"),
};

type GstFields = { gstRegistrationType: GstRegistrationType; gstin: string | null; stateCode: string | null };

function checkGst(store: GstFields, ctx: z.RefinementCtx): void {
  if (store.gstRegistrationType === "unregistered") return;
  if (!store.gstin) {
    ctx.addIssue({ code: "custom", path: ["gstin"], message: "GSTIN is required for a GST-registered store" });
  } else if (store.stateCode && store.stateCode !== store.gstin.slice(0, 2)) {
    ctx.addIssue({ code: "custom", path: ["stateCode"], message: "State does not match the GSTIN" });
  }
}

/** The state a store form keeps when it becomes unregistered and its GSTIN is dropped: a mismatching one goes. */
export function stateWithoutGstin(gstin: string | null | undefined, stateCode: string | null | undefined): string {
  const prefix = gstin?.slice(0, 2) ?? "";
  return prefix in GST_STATES && prefix !== stateCode ? "" : (stateCode ?? "");
}

/** Unregistered stores keep no GSTIN (the state stays); registered stores take a blank state from the GSTIN. */
function normalizeGst<T extends GstFields>(store: T): T {
  if (store.gstRegistrationType === "unregistered") return { ...store, gstin: null };
  return { ...store, stateCode: store.stateCode ?? store.gstin?.slice(0, 2) ?? null };
}

export const storeCreateSchema = z.object(storeShape).superRefine(checkGst).transform(normalizeGst);
export type StoreCreateInput = z.output<typeof storeCreateSchema>;

export const storeUpdateSchema = z
  .object({ storeId: z.uuid(), ...storeShape })
  .superRefine(checkGst)
  .transform(normalizeGst);
export type StoreUpdateInput = z.output<typeof storeUpdateSchema>;

export const storeActiveSchema = z.object({ storeId: z.uuid(), isActive: z.boolean() });
export type StoreActiveInput = z.output<typeof storeActiveSchema>;

// ── Members ──────────────────────────────────────────────────────────────────

/** Needed for a new account and, when the super admin adds one, for an existing account. The service enforces it. */
const newAccountPassword = z
  .string()
  .optional()
  .transform((v) => v || undefined)
  .pipe(passwordSchema.optional());

const accessShape = {
  role: z.enum(ORG_ROLES),
  allStores: z.boolean(),
  storeIds: z.array(z.uuid()).max(500).default([]),
};

type Access = { role: OrgRole; allStores: boolean; storeIds: string[] };

/** Why this role and store access is not allowed, or null. */
export function storeAccessProblem({ role, allStores, storeIds }: Access): string | null {
  if (role === "cashier" && allStores) return "Cashiers can only be given specific stores";
  if (!allStores && storeIds.length === 0) return "Choose at least one store";
  return null;
}

function checkAccess(access: Access, ctx: z.RefinementCtx): void {
  const problem = storeAccessProblem(access);
  if (problem) ctx.addIssue({ code: "custom", path: ["storeIds"], message: problem });
}

function normalizeAccess<T extends Access>(value: T): T {
  return { ...value, storeIds: value.allStores ? [] : [...new Set(value.storeIds)] };
}

export const memberCreateSchema = z
  .object({ name: requiredText(100), email: emailSchema, password: newAccountPassword, ...accessShape })
  .superRefine(checkAccess)
  .transform(normalizeAccess);
export type MemberCreateInput = z.output<typeof memberCreateSchema>;

export const memberUpdateSchema = z
  .object({ membershipId: z.uuid(), ...accessShape })
  .superRefine(checkAccess)
  .transform(normalizeAccess);
export type MemberUpdateInput = z.output<typeof memberUpdateSchema>;

export const memberStatusSchema = z.object({ membershipId: z.uuid(), status: z.enum(MEMBERSHIP_STATUSES) });
export type MemberStatusInput = z.output<typeof memberStatusSchema>;

export const memberPasswordSchema = z.object({ membershipId: z.uuid(), password: passwordSchema });
export type MemberPasswordInput = z.output<typeof memberPasswordSchema>;

// ── Create organization ──────────────────────────────────────────────────────

export const organizationCreateSchema = z
  .object({
    ...organizationShape,
    slug: slugSchema,
    status: z.enum(["trial", "active"]),
    trialEndsAt: trialEndsAtSchema,
    entitlements: entitlementListSchema.optional().transform((v): Partial<Entitlements> => v ?? {}),
    firstStore: storeCreateSchema.nullish().transform((v) => v ?? null),
    owner: z.object({ name: requiredText(100), email: emailSchema, password: newAccountPassword }),
  })
  .superRefine(requireTrialEnd);
export type OrganizationCreateInput = z.output<typeof organizationCreateSchema>;

// ── Settings ─────────────────────────────────────────────────────────────────

/** One level (`storeId` null = organization); a null or missing value clears it (inherit / default). */
export const settingsUpdateSchema = z
  .object({
    storeId: z
      .uuid()
      .nullish()
      .transform((v) => v ?? null),
    values: z
      .array(z.object({ key: z.enum(SETTING_KEYS), value: z.unknown().optional() }))
      .min(1)
      .max(SETTING_KEYS.length),
  })
  .superRefine(({ storeId, values }, ctx) => {
    values.forEach(({ key, value }, index) => {
      const definition = SETTINGS[key];
      const fail = (message: string) => ctx.addIssue({ code: "custom", path: ["values", index, "value"], message });
      if (storeId && definition.scope === "org") return fail("This setting applies to the whole organization");
      if (!storeId && !definition.inherit) return fail("This setting is per store");
      if (value === undefined || value === null) return;
      const parsed = definition.schema.safeParse(value);
      if (!parsed.success) fail(parsed.error.issues[0]?.message ?? "Invalid value");
    });
  });
export type SettingsUpdateInput = z.output<typeof settingsUpdateSchema>;
