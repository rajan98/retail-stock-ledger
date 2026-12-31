import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { hasPermission } from "@/core/auth/permissions";
import { getRequestContext } from "@/core/context";
import { createStoreAction, getOrganization, StoreForm } from "@/modules/tenancy";

export default async function NewStorePage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getRequestContext(orgSlug);
  if (!hasPermission(context, "org.stores.manage")) notFound();
  const { entitlements, usage } = await getOrganization(context);
  const limit = entitlements["stores.max"];
  const storesPath = `/app/${orgSlug}/settings/stores`;

  return (
    <>
      <PageHeader title="Add store" breadcrumbs={[{ label: "Stores", href: storesPath }, { label: "Add store" }]} />
      {usage.activeStores >= limit ? (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>
            Your plan allows {limit} active {limit === 1 ? "store" : "stores"} and all are in use, so a new store cannot
            be saved.
          </AlertDescription>
        </Alert>
      ) : null}
      <StoreForm doneHref={storesPath} onSubmit={createStoreAction.bind(null, { orgSlug })} />
    </>
  );
}
