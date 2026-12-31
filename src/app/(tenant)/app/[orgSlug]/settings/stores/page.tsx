import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { hasPermission } from "@/core/auth/permissions";
import { getRequestContext } from "@/core/context";
import { getOrganization, listStores, setStoreActiveAction, StoresTable } from "@/modules/tenancy";

export default async function StoresSettingsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getRequestContext(orgSlug);
  if (!hasPermission(context, "org.stores.manage")) notFound();
  const [stores, { entitlements, usage }] = await Promise.all([listStores(context), getOrganization(context)]);
  const limit = entitlements["stores.max"];
  const storesPath = `/app/${orgSlug}/settings/stores`;

  return (
    <>
      <PageHeader
        title="Stores"
        description={`${usage.activeStores} of ${limit} active stores used.`}
        actions={
          <Button asChild>
            <Link href={`${storesPath}/new`}>Add store</Link>
          </Button>
        }
      />
      {usage.activeStores >= limit ? (
        <Alert className="mb-4">
          <AlertDescription>
            You have reached your plan&apos;s store limit. Deactivate a store or ask the platform administrator for
            more.
          </AlertDescription>
        </Alert>
      ) : null}
      <StoresTable stores={stores} storesPath={storesPath} onSetActive={setStoreActiveAction.bind(null, { orgSlug })} />
    </>
  );
}
