import { cookies } from "next/headers";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { LAST_STORE_COOKIE, parseLastStore } from "@/components/layout/store-path";
import { getRequestContext, listAccessibleStores } from "@/core/context";

export default async function OrgLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  // Membership check for the whole organization; store pages also check store access.
  const context = await getRequestContext(orgSlug);
  const orgs = await listAccessibleStores(context.db, context.userId);
  const last = parseLastStore((await cookies()).get(LAST_STORE_COOKIE)?.value);

  return (
    <NuqsAdapter>
      <AppShell context={context} orgs={orgs} lastStoreCode={last?.orgSlug === orgSlug ? last.storeCode : null}>
        {children}
      </AppShell>
    </NuqsAdapter>
  );
}
