import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { hasPermission } from "@/core/auth/permissions";
import { getRequestContext } from "@/core/context";
import { getOrganization, OrganizationForm, updateOrganizationAction } from "@/modules/tenancy";

export default async function OrganizationSettingsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getRequestContext(orgSlug);
  if (!hasPermission(context, "org.settings.manage")) notFound();
  const { organization } = await getOrganization(context);

  return (
    <>
      <PageHeader title="Organization" description="Details of your business." />
      <OrganizationForm organization={organization} onSubmit={updateOrganizationAction.bind(null, { orgSlug })} />
    </>
  );
}
