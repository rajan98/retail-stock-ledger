"use client";

import { cn } from "cn";
import { MenuIcon, MoreHorizontalIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactElement } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { isNavItemActive } from "./nav-config";
import { NavLinks, useNavItems } from "./nav-links";

const TAB = "flex flex-1 flex-col items-center gap-0.5 py-2 text-xs";

/** The full navigation in a side sheet, opened by `trigger`. */
function NavSheet({ trigger }: { trigger: ReactElement }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>{trigger}</SheetTrigger>
      <SheetContent side="left" aria-describedby={undefined}>
        <SheetHeader>
          <SheetTitle>Retail Stock Ledger</SheetTitle>
        </SheetHeader>
        <nav aria-label="Main" className="overflow-y-auto px-3 pb-3">
          <NavLinks onNavigate={() => setOpen(false)} />
        </nav>
      </SheetContent>
    </Sheet>
  );
}

/** The ☰ button of the top bar on phones. */
export function MobileMenuButton() {
  return (
    <NavSheet
      trigger={
        <Button variant="ghost" size="icon" className="md:hidden" aria-label="Open menu">
          <MenuIcon />
        </Button>
      }
    />
  );
}

/** Bottom bar on phones. */
export function MobileNav() {
  const pathname = usePathname();
  const items = useNavItems().filter((item) => item.bottomBar);

  return (
    <nav
      aria-label="Quick"
      className="fixed inset-x-0 bottom-0 z-40 flex border-t bg-background md:hidden print:hidden"
    >
      {items.map((item) => {
        const active = isNavItemActive(item, pathname);
        return (
          <Link
            key={item.key}
            href={item.url}
            aria-current={active ? "page" : undefined}
            className={cn(TAB, active ? "font-medium text-foreground" : "text-muted-foreground")}
          >
            <item.icon aria-hidden className="size-5" />
            {item.label}
          </Link>
        );
      })}
      <NavSheet
        trigger={
          <button type="button" className={cn(TAB, "text-muted-foreground")}>
            <MoreHorizontalIcon aria-hidden className="size-5" />
            More
          </button>
        }
      />
    </nav>
  );
}
