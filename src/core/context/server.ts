import "server-only";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { getAuth } from "@/core/auth/provider";
import { getDb } from "@/core/db";
import { getRequestInfo } from "./request-info";
import { buildRequestContext } from "./tenant";
import type { RequestContext, UserContext } from "./types";

/** The signed-in user of this request, or null. Cached while rendering. */
export const getUserContext = cache(async (): Promise<UserContext | null> => {
  const requestHeaders = await headers();
  const session = await getAuth().getSession(requestHeaders);
  if (!session) return null;
  return {
    ...getRequestInfo(requestHeaders),
    db: getDb(),
    userId: session.userId,
    userEmail: session.email,
    userName: session.name,
    sessionId: session.sessionId,
    platformRole: session.platformRole,
  };
});

/** For pages: redirects to `/login` when signed out. */
export async function requireUserPage(): Promise<UserContext> {
  return (await getUserContext()) ?? redirect("/login");
}

/** For tenant pages and layouts: `/login` when signed out, 404 when the org or store is not accessible. */
export const getRequestContext = cache(async (orgSlug: string, storeCode?: string): Promise<RequestContext> => {
  const user = await requireUserPage();
  return (await buildRequestContext(user, orgSlug, storeCode ?? null)) ?? notFound();
});

/** For platform pages: 404 unless the user is the super admin. */
export async function requireSuperAdminPage(): Promise<UserContext> {
  const user = await requireUserPage();
  if (user.platformRole !== "super_admin") notFound();
  return user;
}
