// Input schemas and result types of the owner PIN and restricted views (spec 11). Client-safe.
import { z } from "zod";
import { MAX_PASSWORD_LENGTH } from "@/core/auth/password";
import { UNLOCKED_VIEWS, type EntryView } from "@/core/auth/types";

export const PIN_LENGTH = 6;

export type LedgerStatus = {
  /** The user is an owner and the organization has restricted entries turned on. */
  available: boolean;
  hasPin: boolean;
  view: EntryView;
  /** Seconds until the unlocked view ends; 0 when locked. */
  secondsLeft: number;
};
const PIN_PATTERN = new RegExp(`^\\d{${PIN_LENGTH}}$`);

/** One repeated digit or a straight run (`123456`, `987654`) is guessed first. */
function isGuessable(pin: string): boolean {
  return /^(\d)\1+$/.test(pin) || "01234567890".includes(pin) || "09876543210".includes(pin);
}

export const pinSchema = z.string().regex(PIN_PATTERN, `Enter a ${PIN_LENGTH}-digit PIN`);
const newPinSchema = pinSchema.refine((pin) => !isGuessable(pin), "Choose a PIN that is harder to guess");

export const ownerPinSchema = z
  .object({
    /** The account password, asked again every time. */
    password: z.string().min(1, "Enter your password").max(MAX_PASSWORD_LENGTH, "Too long"),
    /** Required only when a PIN exists. */
    currentPin: z
      .union([z.literal(""), pinSchema])
      .optional()
      .transform((v) => v || undefined),
    newPin: newPinSchema,
    confirmPin: z.string().min(1, "Repeat the new PIN"),
  })
  .refine((v) => v.newPin === v.confirmPin, { path: ["confirmPin"], message: "The PINs do not match" });
export type OwnerPinInput = z.output<typeof ownerPinSchema>;

export const ledgerViewSchema = z.object({ view: z.enum(UNLOCKED_VIEWS) });
export type LedgerViewInput = z.output<typeof ledgerViewSchema>;

export const unlockSchema = ledgerViewSchema.extend({ pin: pinSchema });
export type UnlockInput = z.output<typeof unlockSchema>;
