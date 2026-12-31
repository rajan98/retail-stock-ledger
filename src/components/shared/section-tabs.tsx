"use client";

import { cn } from "cn";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { isNavItemActive } from "@/components/layout/nav-config";

export type SectionTab = { href: string; label: string; exact?: boolean };

/** Section tabs above a group of pages; scrolls sideways on narrow screens. `label` names it for screen readers. */
export function SectionTabs({ label, items }: { label: string; items: SectionTab[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label={label} className="mb-4 overflow-x-auto border-b print:hidden">
      <ul className="flex gap-1">
        {items.map((item) => {
          const active = isNavItemActive({ url: item.href, exact: item.exact }, pathname);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "-mb-px block border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap",
                  active
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
