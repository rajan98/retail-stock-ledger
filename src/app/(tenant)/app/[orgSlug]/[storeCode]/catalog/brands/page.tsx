import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { hasPermission } from "@/core/auth/permissions";
import { getRequestContext } from "@/core/context";
import { BrandsManager, listBrands } from "@/modules/catalog";
import { createBrandAction, updateBrandAction } from "@/modules/catalog/masters-actions";

export default async function BrandsPage({ params }: { params: Promise<{ orgSlug: string; storeCode: string }> }) {
  const { orgSlug, storeCode } = await params;
  const context = await getRequestContext(orgSlug, storeCode);
  if (!hasPermission(context, "catalog.read")) notFound();
  const brands = await listBrands(context);
  const tenant = { orgSlug };

  return (
    <>
      <PageHeader title="Brands" />
      <BrandsManager
        brands={brands}
        canEdit={hasPermission(context, "catalog.write")}
        onCreate={createBrandAction.bind(null, tenant)}
        onUpdate={updateBrandAction.bind(null, tenant)}
      />
    </>
  );
}
