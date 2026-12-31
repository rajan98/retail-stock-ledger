"use client";

import { Building2Icon, ChevronsUpDownIcon, StoreIcon } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { AccessibleOrg } from "@/core/context";
import { useStoreContext } from "@/hooks/use-store-context";
import { switchStorePath } from "./store-path";

const SEARCH_THRESHOLD = 8;

/** Shows the current `Org › Store` and switches between every accessible store (spec 05 §2.1). */
export function StoreSwitcher({ orgs }: { orgs: AccessibleOrg[] }) {
  const { org, store } = useStoreContext();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const overviewPath = (orgSlug: string) => `/app/${orgSlug}/overview`;
  const onOverview = pathname === overviewPath(org.slug);
  const storeLabel = store?.name ?? (onOverview ? "All stores" : null);
  const showSearch = orgs.reduce((count, o) => count + o.stores.length, 0) > SEARCH_THRESHOLD;

  const go = (url: string) => {
    setOpen(false);
    router.push(url);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" className="min-w-0 shrink justify-start" aria-label="Switch store">
          <StoreIcon />
          <span className="truncate">
            {org.name}
            {storeLabel ? ` › ${storeLabel}` : null}
          </span>
          <ChevronsUpDownIcon className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="p-0">
        <Command>
          {/* Hidden for short lists, but kept so keyboard navigation has a focus target. */}
          <div className={showSearch ? undefined : "sr-only"}>
            <CommandInput placeholder="Search stores" />
          </div>
          <CommandList>
            <CommandEmpty>No store found.</CommandEmpty>
            {orgs.map((o) => {
              const canSeeAll = o.role === "owner" || o.role === "admin";
              if (!canSeeAll && o.stores.length === 0) return null;
              return (
                <CommandGroup key={o.orgId} heading={o.orgName}>
                  {o.stores.map((s) => {
                    const current = o.orgSlug === org.slug && s.code === store?.code;
                    return (
                      <CommandItem
                        key={s.id}
                        value={`${o.orgSlug}/${s.code}`}
                        keywords={[o.orgName, s.name]}
                        data-checked={current}
                        onSelect={() => {
                          if (current) setOpen(false);
                          else go(switchStorePath(pathname, { orgSlug: o.orgSlug, storeCode: s.code }));
                        }}
                      >
                        <StoreIcon />
                        <span className="truncate">{s.name}</span>
                      </CommandItem>
                    );
                  })}
                  {canSeeAll ? (
                    <CommandItem
                      value={`${o.orgSlug}/overview`}
                      keywords={[o.orgName, "All stores"]}
                      data-checked={onOverview && o.orgSlug === org.slug}
                      onSelect={() => go(overviewPath(o.orgSlug))}
                    >
                      <Building2Icon />
                      All stores (consolidated)
                    </CommandItem>
                  ) : null}
                </CommandGroup>
              );
            })}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
