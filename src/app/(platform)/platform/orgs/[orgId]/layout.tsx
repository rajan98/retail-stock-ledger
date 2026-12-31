import type { ReactNode } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { SectionTabs } from "@/components/shared/section-tabs";
import { StatusBadge } from "@/components/shared/status-badge";
import { loadOrg } from "./load-org";

export default async function OrganizationLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ orgId: string }>;
}) {
  const { orgId } = await params;
  const { organization } = await loadOrg(orgId);
  const base = `/platform/orgs/${orgId}`;

  return (
    <>
      <PageHeader
        title={organization.name}
        description={organization.slug}
        breadcrumbs={[{ label: "Organizations", href: "/platform/orgs" }, { label: organization.name }]}
        actions={<StatusBadge status={organization.status} />}
      />
      <SectionTabs
        label="Organization"
        items={[
          { href: base, label: "Overview", exact: true },
          { href: `${base}/entitlements`, label: "Entitlements" },
          { href: `${base}/stores`, label: "Stores" },
          { href: `${base}/members`, label: "Members" },
          { href: `${base}/audit`, label: "Audit" },
        ]}
      />
      {children}
    </>
  );
}
