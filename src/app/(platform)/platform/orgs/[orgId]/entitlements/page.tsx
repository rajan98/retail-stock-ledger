import { EntitlementsForm, updateEntitlementsForOrgAction } from "@/modules/platform-admin";
import { loadOrg } from "../load-org";

export default async function OrganizationEntitlementsPage({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  const { entitlements, usage } = await loadOrg(orgId);

  return (
    <EntitlementsForm
      key={orgId}
      entitlements={entitlements}
      usage={usage}
      onSubmit={updateEntitlementsForOrgAction.bind(null, orgId)}
    />
  );
}
