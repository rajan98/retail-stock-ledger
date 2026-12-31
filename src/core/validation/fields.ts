// Input field rules shared by several modules' schemas. Client-safe. Optional fields accept "" and become null.
import { z } from "zod";
import { GST_STATES } from "@/core/tenancy/types";

export const GSTIN_PATTERN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const PHONE_PATTERN = /^\+?[0-9][0-9 -]{5,18}[0-9]$/;

export const requiredText = (max: number, message = "Required") => z.string().trim().min(1, message).max(max);

export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);

export const optionalMatching = (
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

/** A uuid from a select, or null when nothing is chosen. */
export const optionalId = z
  .union([z.uuid(), z.literal("")])
  .nullish()
  .transform((v) => v || null);

/** A GSTIN with a known state code, upper-cased. */
export const optionalGstin = optionalMatching(
  (v) => GSTIN_PATTERN.test(v) && v.slice(0, 2) in GST_STATES,
  "Enter a valid 15-character GSTIN",
  (v) => v.toUpperCase(),
);
export const optionalPhone = optionalMatching((v) => PHONE_PATTERN.test(v), "Enter a valid phone number");
export const optionalEmail = optionalMatching(
  (v) => z.email().safeParse(v).success,
  "Enter a valid email",
  (v) => v.toLowerCase(),
);

/** A business date `yyyy-MM-dd` from a date input. */
export const businessDate = z.iso.date("Enter a date");

/** True for "0", "0.00" and ".0"; check the decimal pattern first. */
export const isZeroText = (value: string) => /^0*\.?0*$/.test(value);
