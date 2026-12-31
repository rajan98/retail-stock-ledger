import { createStoreForOrgAction } from "@/modules/platform-admin";
import { StoreForm } from "@/modules/tenancy";
import { loadOrg } from "../../load-org";

export default async function NewOrganizationStorePage({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  await loadOrg(orgId);

  return (
    <>
      <h2 className="mb-4 font-semibold">New store</h2>
      <StoreForm doneHref={`/platform/orgs/${orgId}/stores`} onSubmit={createStoreForOrgAction.bind(null, orgId)} />
    </>
  );
}
