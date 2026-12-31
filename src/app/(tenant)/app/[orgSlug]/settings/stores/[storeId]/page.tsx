import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { hasPermission } from "@/core/auth/permissions";
import { getRequestContext } from "@/core/context";
import { listStores, StoreForm, updateStoreAction } from "@/modules/tenancy";

export default async function EditStorePage({ params }: { params: Promise<{ orgSlug: string; storeId: string }> }) {
  const { orgSlug, storeId } = await params;
  const context = await getRequestContext(orgSlug);
  if (!hasPermission(context, "org.stores.manage")) notFound();
  // Scoped to the organization, so an unknown or foreign id is simply not found.
  const store = (await listStores(context)).find((s) => s.id === storeId) ?? notFound();
  const storesPath = `/app/${orgSlug}/settings/stores`;

  return (
    <>
      <PageHeader
        title={store.name}
        breadcrumbs={[{ label: "Stores", href: storesPath }, { label: store.name }]}
        actions={<StatusBadge status={store.isActive ? "active" : "inactive"} />}
      />
      <StoreForm
        key={store.id}
        store={store}
        doneHref={storesPath}
        onSubmit={updateStoreAction.bind(null, { orgSlug })}
      />
    </>
  );
}
