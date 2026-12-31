"use client";

import type { ReactNode } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export type ItemTab = { id: string; label: string; content: ReactNode };

/** Tabs of the item page. Every panel stays mounted, so unsaved input survives switching tabs. */
export function ItemTabs({ tabs }: { tabs: ItemTab[] }) {
  return (
    <Tabs defaultValue={tabs[0]?.id} className="gap-4">
      <div className="overflow-x-auto border-b pb-1">
        <TabsList variant="line" aria-label="Item sections">
          {tabs.map((tab) => (
            <TabsTrigger key={tab.id} value={tab.id}>
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
      {tabs.map((tab) => (
        <TabsContent key={tab.id} value={tab.id} forceMount className="data-[state=inactive]:hidden">
          {tab.content}
        </TabsContent>
      ))}
    </Tabs>
  );
}
