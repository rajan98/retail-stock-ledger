import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { hasPermission } from "@/core/auth/permissions";
import { getRequestContext } from "@/core/context";
import { ItemGroupsManager, listBrands, listCategories, listItemGroups } from "@/modules/catalog";
import { createItemGroupAction, updateItemGroupAction } from "@/modules/catalog/masters-actions";

export default async function ItemGroupsPage({ params }: { params: Promise<{ orgSlug: string; storeCode: string }> }) {
  const { orgSlug, storeCode } = await params;
  const context = await getRequestContext(orgSlug, storeCode);
  if (!hasPermission(context, "catalog.read")) notFound();
  const [groups, brands, categories] = await Promise.all([
    listItemGroups(context),
    listBrands(context),
    listCategories(context),
  ]);
  const tenant = { orgSlug };

  return (
    <>
      <PageHeader title="Item groups" />
      <ItemGroupsManager
        groups={groups}
        brands={brands}
        categories={categories}
        canEdit={hasPermission(context, "catalog.write")}
        onCreate={createItemGroupAction.bind(null, tenant)}
        onUpdate={updateItemGroupAction.bind(null, tenant)}
      />
    </>
  );
}
