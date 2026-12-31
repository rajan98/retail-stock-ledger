import { notFound } from "next/navigation";
import { updateStoreForOrgAction } from "@/modules/platform-admin";
import { listStores, StoreForm } from "@/modules/tenancy";
import { loadOrg } from "../../load-org";

export default async function EditOrganizationStorePage({
  params,
}: {
  params: Promise<{ orgId: string; storeId: string }>;
}) {
  const { orgId, storeId } = await params;
  const { actor } = await loadOrg(orgId);
  // Scoped to the organization, so an unknown or foreign id is simply not found.
  const store = (await listStores(actor)).find((s) => s.id === storeId) ?? notFound();

  return (
    <>
      <h2 className="mb-4 font-semibold">{store.name}</h2>
      <StoreForm
        key={store.id}
        store={store}
        doneHref={`/platform/orgs/${orgId}/stores`}
        onSubmit={updateStoreForOrgAction.bind(null, orgId)}
      />
    </>
  );
}
