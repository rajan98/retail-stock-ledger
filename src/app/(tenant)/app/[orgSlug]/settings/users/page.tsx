import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { hasPermission } from "@/core/auth/permissions";
import { getRequestContext } from "@/core/context";
import {
  createMemberAction,
  getOrganization,
  listMembers,
  listStores,
  MembersManager,
  setMemberPasswordAction,
  setMemberStatusAction,
  updateMemberAction,
} from "@/modules/tenancy";

export default async function UsersSettingsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getRequestContext(orgSlug);
  if (!hasPermission(context, "org.users.manage")) notFound();
  const [members, stores, { entitlements, usage }] = await Promise.all([
    listMembers(context),
    listStores(context),
    getOrganization(context),
  ]);
  const tenant = { orgSlug };

  return (
    <>
      <PageHeader
        title="Users"
        description={`${usage.activeUsers} of ${entitlements["users.max"]} active users used.`}
      />
      <MembersManager
        members={members}
        stores={stores.map(({ id, name, code, isActive }) => ({ id, name, code, isActive }))}
        actorRole={context.platformRole === "super_admin" ? null : context.role}
        onCreate={createMemberAction.bind(null, tenant)}
        onUpdate={updateMemberAction.bind(null, tenant)}
        onSetStatus={setMemberStatusAction.bind(null, tenant)}
        onSetPassword={setMemberPasswordAction.bind(null, tenant)}
      />
    </>
  );
}
