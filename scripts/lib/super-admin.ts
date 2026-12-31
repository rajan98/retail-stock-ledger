// Creates or recovers a platform super admin (spec 05 §1). Used by scripts/create-super-admin.ts.
import { eq } from "drizzle-orm";
import { recordAudit } from "@/core/audit";
import { emailSchema, passwordSchema } from "@/core/auth/password";
import { getAuth } from "@/core/auth/provider";
import { users } from "@/core/auth/schema";
import { getDb, withTransaction } from "@/core/db";

export const DEFAULT_SUPER_ADMIN_NAME = "Super Admin";

export type SuperAdminInput = {
  email: string;
  password: string;
  /** Kept as it is for an existing user when omitted. */
  name?: string;
};

/**
 * Creates the user as super admin, or promotes and re-activates an existing one and replaces the password
 * (which revokes their sessions). Audited; the password is never logged.
 */
export async function upsertSuperAdmin(input: SuperAdminInput): Promise<{ userId: string; created: boolean }> {
  const email = emailSchema.parse(input.email);
  const password = passwordSchema.parse(input.password);
  const name = input.name?.trim() || undefined;

  return withTransaction({ db: getDb() }, async (tx) => {
    const [existing] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email));
    let userId: string;
    if (existing) {
      userId = existing.id;
      await tx
        .update(users)
        .set({ platformRole: "super_admin", status: "active", ...(name ? { name } : {}) })
        .where(eq(users.id, userId));
      await getAuth().setPassword(tx, userId, password);
    } else {
      const user = { name: name ?? DEFAULT_SUPER_ADMIN_NAME, email, password, platformRole: "super_admin" as const };
      ({ id: userId } = await getAuth().createUser(tx, user));
    }
    await recordAudit(
      tx,
      { userId: null },
      {
        action: existing ? "user.promote_super_admin" : "user.create_super_admin",
        entityType: "user",
        entityId: userId,
        summary: existing ? `${email} made super admin and password reset (CLI)` : `Super admin ${email} created (CLI)`,
      },
    );
    return { userId, created: !existing };
  });
}
