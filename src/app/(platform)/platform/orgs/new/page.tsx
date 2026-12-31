import { PageHeader } from "@/components/shared/page-header";
import { requireSuperAdminPage } from "@/core/context";
import { CreateOrganizationForm } from "@/modules/platform-admin";

export default async function NewOrganizationPage() {
  await requireSuperAdminPage();

  return (
    <>
      <PageHeader
        title="New organization"
        breadcrumbs={[{ label: "Organizations", href: "/platform/orgs" }, { label: "New organization" }]}
      />
      <CreateOrganizationForm />
    </>
  );
}
