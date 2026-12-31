// Input schemas of the platform console. Client-safe.
import { z } from "zod";
import { passwordSchema } from "@/core/auth/password";
import { USER_STATUSES } from "@/core/auth/types";

const orgRefSchema = z.object({ orgId: z.uuid() });

/**
 * A tenancy input plus the organization it applies to. An intersection (not a wrapper object) keeps the field
 * paths, so server-side field errors land on the fields of the reused tenancy forms.
 */
export const forOrg = <S extends z.ZodType>(schema: S) => z.intersection(orgRefSchema, schema);

export const userStatusSchema = z.object({ userId: z.uuid(), status: z.enum(USER_STATUSES) });
export type UserStatusInput = z.output<typeof userStatusSchema>;

export const userPasswordSchema = z.object({ userId: z.uuid(), password: passwordSchema });
export type UserPasswordInput = z.output<typeof userPasswordSchema>;

/** Promotion needs a new password; demotion needs none. */
export const superAdminSchema = z
  .object({ userId: z.uuid(), superAdmin: z.boolean(), password: passwordSchema.optional() })
  .superRefine(({ superAdmin, password }, ctx) => {
    if (superAdmin && !password) ctx.addIssue({ code: "custom", path: ["password"], message: "Enter a new password" });
  });
export type SuperAdminInput = z.output<typeof superAdminSchema>;

export const clearOwnerPinSchema = z.object({ orgId: z.uuid(), userId: z.uuid() });
export type ClearOwnerPinInput = z.output<typeof clearOwnerPinSchema>;
