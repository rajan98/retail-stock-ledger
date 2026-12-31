import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { hasPermission } from "@/core/auth/permissions";
import { getRequestContext } from "@/core/context";
import { CategoriesManager, listCategories } from "@/modules/catalog";
import { createCategoryAction, updateCategoryAction } from "@/modules/catalog/masters-actions";

export default async function CategoriesPage({ params }: { params: Promise<{ orgSlug: string; storeCode: string }> }) {
  const { orgSlug, storeCode } = await params;
  const context = await getRequestContext(orgSlug, storeCode);
  if (!hasPermission(context, "catalog.read")) notFound();
  const categories = await listCategories(context);
  const tenant = { orgSlug };

  return (
    <>
      <PageHeader title="Categories" />
      <CategoriesManager
        categories={categories}
        canEdit={hasPermission(context, "catalog.write")}
        onCreate={createCategoryAction.bind(null, tenant)}
        onUpdate={updateCategoryAction.bind(null, tenant)}
      />
    </>
  );
}
