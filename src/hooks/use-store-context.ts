"use client";

import { usePathname } from "next/navigation";
import { createContext, createElement, useContext, useMemo, useState, type ReactNode } from "react";
import { storeCodeFromPath } from "@/components/layout/store-path";
import type { Permission } from "@/core/auth/permissions";
import type { Entitlements } from "@/core/entitlements/registry";
import type { OrgRole, OrgStatus } from "@/core/tenancy/types";

export type StoreSummary = { id: string; code: string; name: string };

/** Serializable tenant data the server layout hands to the client. */
export type StoreContextData = {
  org: { id: string; slug: string; name: string; status: OrgStatus };
  /** Active stores of this org the user can open. */
  stores: StoreSummary[];
  /** Last used store of this org (cookie), for links on org-level pages. */
  lastStoreCode: string | null;
  role: OrgRole;
  permissions: Permission[];
  entitlements: Entitlements;
};

export type StoreContextValue = {
  org: StoreContextData["org"];
  stores: StoreSummary[];
  role: OrgRole;
  permissions: ReadonlySet<Permission>;
  entitlements: Entitlements;
  /** The store of the current URL; null on org-level pages. */
  store: StoreSummary | null;
  /** The store that navigation links point to: current, else last used, else first. */
  navStore: StoreSummary | null;
  /** Suspended organizations are read-only. */
  readOnly: boolean;
};

const StoreContext = createContext<StoreContextValue | null>(null);

export function StoreContextProvider({ value, children }: { value: StoreContextData; children?: ReactNode }) {
  const pathname = usePathname();
  const { org, stores, role, entitlements } = value;
  const permissions = useMemo(() => new Set(value.permissions), [value.permissions]);

  const urlCode = storeCodeFromPath(pathname, org.slug);
  const store = stores.find((s) => s.code === urlCode) ?? null;
  // The layout does not re-render on client navigation, so remember the last store seen in the URL here.
  const [lastCode, setLastCode] = useState(value.lastStoreCode);
  if (store && store.code !== lastCode) setLastCode(store.code);
  const navStore = store ?? stores.find((s) => s.code === lastCode) ?? stores[0] ?? null;

  const context: StoreContextValue = {
    org,
    stores,
    role,
    permissions,
    entitlements,
    store,
    navStore,
    readOnly: org.status === "suspended",
  };
  return createElement(StoreContext.Provider, { value: context }, children);
}

/** Current org and store on the client. Only usable inside the tenant app shell. */
export function useStoreContext(): StoreContextValue {
  const context = useContext(StoreContext);
  if (!context) throw new Error("useStoreContext must be used inside StoreContextProvider");
  return context;
}
