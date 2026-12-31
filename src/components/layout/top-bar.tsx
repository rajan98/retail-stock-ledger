import { SearchIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AccessibleOrg } from "@/core/context";
import { LedgerViewSwitcher } from "./ledger-view-switcher";
import { MobileMenuButton } from "./mobile-nav";
import { StoreSwitcher } from "./store-switcher";
import { UserMenu, type UserMenuProps } from "./user-menu";

export function TopBar({ orgs, user }: { orgs: AccessibleOrg[]; user: UserMenuProps }) {
  return (
    <header className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b bg-background px-3 print:hidden">
      <MobileMenuButton />
      <span className="hidden font-semibold md:inline">RSL</span>
      <StoreSwitcher orgs={orgs} />
      <LedgerViewSwitcher />
      {/* Global search arrives in a later phase. */}
      <Button variant="outline" disabled className="ml-2 hidden w-full max-w-sm justify-start lg:flex">
        <SearchIcon />
        Search items, bills, parties
      </Button>
      <div className="ml-auto">
        <UserMenu {...user} />
      </div>
    </header>
  );
}
