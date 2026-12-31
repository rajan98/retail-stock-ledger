import type { ReactNode } from "react";
import type { AccessibleOrg, RequestContext } from "@/core/context";
import { StoreContextProvider, type StoreContextData } from "@/hooks/use-store-context";
import { MobileNav } from "./mobile-nav";
import { OrgStatusBanner } from "./org-status-banner";
import { SideNav } from "./side-nav";
import { TopBar } from "./top-bar";

type Props = {
  context: RequestContext;
  orgs: AccessibleOrg[];
  lastStoreCode: string | null;
  children: ReactNode;
};

/** Frame of every tenant page: top bar, navigation, status banners and the client store context. */
export function AppShell({ context, orgs, lastStoreCode, children }: Props) {
  const data: StoreContextData = {
    org: { id: context.orgId, slug: context.orgSlug, name: context.orgName, status: context.orgStatus },
    stores: orgs.find((o) => o.orgId === context.orgId)?.stores ?? [],
    lastStoreCode,
    role: context.role,
    permissions: [...context.permissions],
    entitlements: context.entitlements,
  };

  return (
    <StoreContextProvider value={data}>
      <TopBar
        orgs={orgs}
        user={{
          name: context.userName,
          email: context.userEmail,
          isSuperAdmin: context.platformRole === "super_admin",
        }}
      />
      <div className="flex flex-1">
        <SideNav />
        <main className="min-w-0 flex-1 p-4 pb-20 md:p-6">
          <OrgStatusBanner
            status={context.orgStatus}
            trialEndsAt={context.trialEndsAt}
            timeZone={context.storeTimezone}
          />
          {children}
        </main>
      </div>
      <MobileNav />
    </StoreContextProvider>
  );
}
