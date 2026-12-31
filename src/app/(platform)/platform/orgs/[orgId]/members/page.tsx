import {
  createMemberForOrgAction,
  listOwnerPinUserIds,
  OwnerPinList,
  setMemberPasswordForOrgAction,
  setMemberStatusForOrgAction,
  updateMemberForOrgAction,
} from "@/modules/platform-admin";
import { listMembers, listStores, MembersManager } from "@/modules/tenancy";
import { loadOrg } from "../load-org";

export default async function OrganizationMembersPage({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  const { actor, entitlements, usage } = await loadOrg(orgId);
  const [members, stores, pinUserIds] = await Promise.all([
    listMembers(actor),
    listStores(actor),
    listOwnerPinUserIds(actor),
  ]);
  const owners = members
    .filter((member) => member.role === "owner")
    .map(({ userId, name, email }) => ({ userId, name, email, hasPin: pinUserIds.includes(userId) }));

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">
          {usage.activeUsers} of {entitlements["users.max"]} active users used.
        </p>
        <MembersManager
          members={members}
          stores={stores.map(({ id, name, code, isActive }) => ({ id, name, code, isActive }))}
          actorRole={null}
          onCreate={createMemberForOrgAction.bind(null, orgId)}
          onUpdate={updateMemberForOrgAction.bind(null, orgId)}
          onSetStatus={setMemberStatusForOrgAction.bind(null, orgId)}
          onSetPassword={setMemberPasswordForOrgAction.bind(null, orgId)}
        />
      </div>
      <section aria-labelledby="pin-heading" className="flex flex-col gap-2">
        <h2 id="pin-heading" className="font-semibold">
          Owner PINs
        </h2>
        <p className="text-sm text-muted-foreground">Clear a forgotten restricted-view PIN. PINs are never shown.</p>
        <OwnerPinList orgId={orgId} owners={owners} />
      </section>
    </div>
  );
}
