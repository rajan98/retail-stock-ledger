"use client";

import { cn } from "cn";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useStoreContext } from "@/hooks/use-store-context";
import { isNavItemActive, NAV_ITEMS, visibleNavItems, type VisibleNavItem } from "./nav-config";

/** Navigation entries allowed for the current user and organization. */
export function useNavItems(): VisibleNavItem[] {
  const { org, navStore, role, permissions, entitlements } = useStoreContext();
  return visibleNavItems(
    NAV_ITEMS,
    { role, permissions, entitlements },
    { orgSlug: org.slug, storeCode: navStore?.code ?? null },
  );
}

export function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const items = useNavItems();

  return (
    <ul className="flex flex-col gap-0.5">
      {items.map((item, index) => {
        const active = isNavItemActive(item, pathname);
        return (
          <li key={item.key}>
            {item.section && item.section !== items[index - 1]?.section ? (
              <p className="px-2 pt-3 pb-1 text-xs font-medium text-muted-foreground uppercase">{item.section}</p>
            ) : null}
            <Link
              href={item.url}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted",
                active && "bg-muted font-medium",
              )}
            >
              <item.icon aria-hidden className="size-4" />
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
