"use client";

import type { ReactNode } from "react";
import type { Permission } from "@/core/auth/permissions";
import type { BoolEntitlementKey } from "@/core/entitlements/registry";
import { useStoreContext } from "@/hooks/use-store-context";

type GateProps = { children: ReactNode; fallback?: ReactNode };

// Gates only hide UI. The server must check the same permission or entitlement (AGENTS.md golden rule 9).

export function PermissionGate({ permission, children, fallback = null }: GateProps & { permission: Permission }) {
  return useStoreContext().permissions.has(permission) ? children : fallback;
}

export function FeatureGate({ feature, children, fallback = null }: GateProps & { feature: BoolEntitlementKey }) {
  return useStoreContext().entitlements[feature] ? children : fallback;
}
