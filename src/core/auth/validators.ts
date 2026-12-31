// Client-safe input schemas for sign-in and account forms; the server validates with the same ones.
import { z } from "zod";
import { MAX_PASSWORD_LENGTH, emailSchema, passwordSchema } from "./password";

const existingPassword = (message: string) => z.string().min(1, message).max(MAX_PASSWORD_LENGTH, "Too long");

export const signInSchema = z.object({
  email: z.string().max(254, "Too long").pipe(emailSchema),
  password: existingPassword("Enter your password"),
});

export const changePasswordSchema = z
  .object({
    currentPassword: existingPassword("Enter your current password"),
    newPassword: passwordSchema,
    confirmPassword: z.string().min(1, "Repeat the new password"),
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    path: ["confirmPassword"],
    message: "The passwords do not match",
  });

export type SignInInput = z.input<typeof signInSchema>;
export type ChangePasswordInput = z.input<typeof changePasswordSchema>;
