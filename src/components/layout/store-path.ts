// Tenant URL helpers for the app shell (spec 05 §2). Pure and client-safe.

import { ORG_PAGE_SEGMENTS } from "@/core/tenancy/types";

export const LAST_STORE_COOKIE = "rsl_last_store";

export { ORG_PAGE_SEGMENTS };

/** Every record id is a UUID, so a UUID segment marks a detail page. */
const RECORD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const storePath = (orgSlug: string, storeCode: string) => `/app/${orgSlug}/${storeCode}`;

/** The store code of a store page URL, or null on org-level and non-tenant pages. */
export function storeCodeFromPath(pathname: string, orgSlug: string): string | null {
  const [app, org, segment] = pathname.split("/").filter(Boolean);
  if (app !== "app" || org !== orgSlug || !segment || ORG_PAGE_SEGMENTS.includes(segment)) return null;
  return segment;
}

/**
 * Where the store switcher goes: the same sub-path in the target store. Detail pages fall back to their list page,
 * and pages outside a store go to the target's dashboard.
 */
export function switchStorePath(pathname: string, target: { orgSlug: string; storeCode: string }): string {
  const base = storePath(target.orgSlug, target.storeCode);
  const [app, org, segment, ...rest] = pathname.split("/").filter(Boolean);
  if (app !== "app" || !org || !segment || !storeCodeFromPath(pathname, org)) return base;
  const firstId = rest.findIndex((part) => RECORD_ID.test(part));
  return [base, ...(firstId === -1 ? rest : rest.slice(0, firstId))].join("/");
}

/** Splits the `rsl_last_store` cookie value (`orgSlug/storeCode`). */
export function parseLastStore(value: string | undefined): { orgSlug: string; storeCode: string } | null {
  const [orgSlug, storeCode, ...extra] = (value ?? "").split("/");
  return orgSlug && storeCode && extra.length === 0 ? { orgSlug, storeCode } : null;
}

/** Where `/app` redirects: last used store if still accessible, else first store, else platform or no-access. */
export function landingPath(
  orgs: readonly { orgSlug: string; stores: readonly { code: string }[] }[],
  lastStore: string | undefined,
  isSuperAdmin: boolean,
): string {
  const last = parseLastStore(lastStore);
  if (last && orgs.some((o) => o.orgSlug === last.orgSlug && o.stores.some((s) => s.code === last.storeCode))) {
    return storePath(last.orgSlug, last.storeCode);
  }
  for (const org of orgs) {
    const [store] = org.stores;
    if (store) return storePath(org.orgSlug, store.code);
  }
  return isSuperAdmin ? "/platform" : "/app/no-access";
}
