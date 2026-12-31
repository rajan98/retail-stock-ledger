import { DateText } from "@/components/shared/date-text";
import {
  OrgStatusControls,
  PLATFORM_TIME_ZONE,
  setOrganizationStatusForOrgAction,
  updateOrganizationForOrgAction,
} from "@/modules/platform-admin";
import { OrganizationForm } from "@/modules/tenancy";
import { loadOrg } from "./load-org";

export default async function OrganizationOverviewPage({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  const { organization, entitlements, usage } = await loadOrg(orgId);

  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="status-heading" className="flex flex-col gap-2">
        <h2 id="status-heading" className="font-semibold">
          Status
        </h2>
        <p className="text-sm text-muted-foreground">
          {usage.activeStores} of {entitlements["stores.max"]} stores and {usage.activeUsers} of{" "}
          {entitlements["users.max"]} users used. Created{" "}
          <DateText value={organization.createdAt} timeZone={PLATFORM_TIME_ZONE} />.
          {organization.status === "trial" && organization.trialEndsAt ? (
            <>
              {" "}
              Trial ends <DateText value={organization.trialEndsAt} timeZone={PLATFORM_TIME_ZONE} />.
            </>
          ) : null}
        </p>
        <OrgStatusControls
          status={organization.status}
          onChangeStatus={setOrganizationStatusForOrgAction.bind(null, orgId)}
        />
      </section>
      <section aria-labelledby="profile-heading" className="flex flex-col gap-2">
        <h2 id="profile-heading" className="font-semibold">
          Profile
        </h2>
        <OrganizationForm
          key={organization.id}
          organization={organization}
          onSubmit={updateOrganizationForOrgAction.bind(null, orgId)}
          showNotes
        />
      </section>
    </div>
  );
}
