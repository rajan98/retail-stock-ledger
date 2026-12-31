"use client";

import { useEffect } from "react";
import { LAST_STORE_COOKIE } from "./store-path";

const ONE_YEAR_SECONDS = 31_536_000;

/** Remembers the open store so `/app` returns to it. Server components cannot set cookies while rendering. */
export function RememberStore({ orgSlug, storeCode }: { orgSlug: string; storeCode: string }) {
  useEffect(() => {
    document.cookie = `${LAST_STORE_COOKIE}=${orgSlug}/${storeCode}; path=/; max-age=${ONE_YEAR_SECONDS}; samesite=lax`;
  }, [orgSlug, storeCode]);
  return null;
}
