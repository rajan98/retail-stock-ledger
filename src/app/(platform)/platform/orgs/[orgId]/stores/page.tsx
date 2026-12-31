import Link from "next/link";
import { Button } from "@/components/ui/button";
import { setStoreActiveForOrgAction } from "@/modules/platform-admin";
import { listStores, StoresTable } from "@/modules/tenancy";
import { loadOrg } from "../load-org";

export default async function OrganizationStoresPage({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  const { actor, entitlements, usage } = await loadOrg(orgId);
  const stores = await listStores(actor);
  const storesPath = `/platform/orgs/${orgId}/stores`;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {usage.activeStores} of {entitlements["stores.max"]} active stores used.
        </p>
        <Button asChild>
          <Link href={`${storesPath}/new`}>Add store</Link>
        </Button>
      </div>
      <StoresTable stores={stores} storesPath={storesPath} onSetActive={setStoreActiveForOrgAction.bind(null, orgId)} />
    </div>
  );
}
