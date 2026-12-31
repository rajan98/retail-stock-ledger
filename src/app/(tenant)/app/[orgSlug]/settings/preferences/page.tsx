import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { hasPermission } from "@/core/auth/permissions";
import { getRequestContext } from "@/core/context";
import { getSetting } from "@/core/settings";
// Saving preferences also rebuilds catalog search text, so the action lives in the catalog module.
import { updatePreferencesAction } from "@/modules/catalog";
import {
  getSettingsForm,
  listStores,
  PROFILE_SETTING_KEYS,
  SettingsForm,
  SettingsScopeSelect,
  StoreProfileForm,
} from "@/modules/tenancy";

export default async function PreferencesPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ store?: string | string[] }>;
}) {
  const [{ orgSlug }, { store: storeParam }] = await Promise.all([params, searchParams]);
  const context = await getRequestContext(orgSlug);
  if (!hasPermission(context, "org.settings.manage")) notFound();

  const stores = await listStores(context);
  const store = storeParam === undefined ? null : (stores.find((s) => s.id === storeParam) ?? notFound());
  const storeId = store?.id ?? null;
  const orgItems = await getSettingsForm(context, null);
  const levelItems = storeId ? await getSettingsForm(context, storeId) : orgItems;
  const items = levelItems.filter((item) => !PROFILE_SETTING_KEYS.includes(item.key));
  const profileTarget = storeId ? { db: context.db, orgId: context.orgId, storeId } : null;
  const profile = profileTarget
    ? await Promise.all([
        getSetting(profileTarget, "store.profile"),
        getSetting(profileTarget, "store.profile_overrides"),
      ])
    : null;

  return (
    <>
      <PageHeader title="Preferences" description="A store's own value wins over the organization's value." />
      <SettingsScopeSelect
        basePath={`/app/${orgSlug}/settings/preferences`}
        storeId={storeId}
        stores={stores.map(({ id, name, isActive }) => ({ id, name, isActive }))}
      />
      <SettingsForm
        // Remounts with the stored values after saving or switching the level.
        key={JSON.stringify([storeId, items.map((item) => item.ownValue)])}
        storeId={storeId}
        items={items}
        inherited={storeId ? Object.fromEntries(orgItems.map((item) => [item.key, item.value])) : undefined}
        onSubmit={updatePreferencesAction.bind(null, { orgSlug })}
      />
      {storeId && profile ? (
        <StoreProfileForm
          key={JSON.stringify([storeId, profile])}
          orgSlug={orgSlug}
          storeId={storeId}
          profile={profile[0]}
          overrides={profile[1]}
          canManage
        />
      ) : null}
    </>
  );
}
