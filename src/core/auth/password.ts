// Password policy (spec 09). Client-safe, so forms and server validate the same rules.
import { z } from "zod";

export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 128;

// Common passwords of at least MIN_PASSWORD_LENGTH characters.
const COMMON = new Set([
  "1234567890",
  "12345678910",
  "0123456789",
  "1234567891",
  "qwertyuiop",
  "qwerty1234",
  "qwerty12345",
  "password123",
  "password1234",
  "password12345",
  "passw0rd123",
  "admin12345",
  "administrator",
  "iloveyou123",
  "welcome123",
  "welcome1234",
  "abcdefghij",
  "abc1234567",
  "1q2w3e4r5t",
  "india12345",
]);

export const passwordSchema = z
  .string()
  .min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters`)
  .max(MAX_PASSWORD_LENGTH, `Use at most ${MAX_PASSWORD_LENGTH} characters`)
  .refine((v) => !COMMON.has(v.toLowerCase()), "This password is too common")
  .refine((v) => new Set(v).size > 2, "Use more different characters");

/** Login ids are stored lowercase. */
export const emailSchema = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email"));
