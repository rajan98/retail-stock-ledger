"use server";

import { headers } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { defineAction } from "@/core/actions";
import { recordAudit } from "@/core/audit";
import { getAuth } from "@/core/auth/provider";
import { resetRateLimit } from "@/core/auth/rate-limit";
import { consumePasswordAttempt, signIn } from "@/core/auth/sign-in";
import { changePasswordSchema, type SignInInput } from "@/core/auth/validators";
import { getUserContext } from "@/core/context";
import { toActionResult, type ActionResult } from "@/core/errors";

/** The one action for anonymous users, so it cannot use `defineAction`; all guards are in `signIn`. */
export async function signInAction(input: SignInInput): Promise<ActionResult<null>> {
  try {
    await signIn(input, await headers());
    return { ok: true, data: null };
  } catch (error) {
    unstable_rethrow(error);
    return toActionResult(error);
  }
}

/** Ends the current session, audits it and goes to the login page. */
export async function signOutAction(): Promise<void> {
  // Read before the session is gone.
  const user = await getUserContext();
  await getAuth().signOut(await headers());
  if (user) {
    await recordAudit(user.db, user, {
      action: "user.logout",
      entityType: "user",
      entityId: user.userId,
      summary: `${user.userEmail} signed out`,
    });
  }
  redirect("/login");
}

/** Changes the signed-in user's own password and revokes their other sessions. */
export const changePasswordAction = defineAction({
  scope: "user",
  input: changePasswordSchema,
  handler: async (ctx, { currentPassword, newPassword }) => {
    const key = `rsl:change-password:${ctx.userId}`;
    await consumePasswordAttempt(key);
    await getAuth().changePassword({ currentPassword, newPassword }, await headers());
    await resetRateLimit(ctx.db, key);
    await recordAudit(ctx.db, ctx, {
      action: "user.change_password",
      entityType: "user",
      entityId: ctx.userId,
      summary: `${ctx.userEmail} changed their password`,
    });
    return null;
  },
});
