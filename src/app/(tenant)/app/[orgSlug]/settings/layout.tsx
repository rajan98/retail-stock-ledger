import type { ReactNode } from "react";
import { SectionTabs } from "@/components/shared/section-tabs";
import { hasPermission, type Permission } from "@/core/auth/permissions";
import { getRequestContext } from "@/core/context";

const SECTIONS: { path: string; label: string; permission: Permission; exact?: boolean }[] = [
  { path: "", label: "Organization", permission: "org.settings.manage", exact: true },
  { path: "/stores", label: "Stores", permission: "org.stores.manage" },
  { path: "/users", label: "Users", permission: "org.users.manage" },
  { path: "/preferences", label: "Preferences", permission: "org.settings.manage" },
];

// Navigation only: every page checks its own permission.
export default async function SettingsLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const context = await getRequestContext(orgSlug);
  const items = SECTIONS.filter((section) => hasPermission(context, section.permission)).map((section) => ({
    href: `/app/${orgSlug}/settings${section.path}`,
    label: section.label,
    exact: section.exact,
  }));

  return (
    <>
      <SectionTabs label="Settings" items={items} />
      {children}
    </>
  );
}
