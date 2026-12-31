import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { hasPermission } from "@/core/auth/permissions";
import { getRequestContext } from "@/core/context";
import { listUnits, UnitsManager } from "@/modules/catalog";
import { createUnitAction, updateUnitAction } from "@/modules/catalog/masters-actions";

export default async function UnitsPage({ params }: { params: Promise<{ orgSlug: string; storeCode: string }> }) {
  const { orgSlug, storeCode } = await params;
  const context = await getRequestContext(orgSlug, storeCode);
  if (!hasPermission(context, "catalog.read")) notFound();
  const units = await listUnits(context, { includeInactive: true });
  const tenant = { orgSlug };

  return (
    <>
      <PageHeader title="Units" />
      <UnitsManager
        units={units}
        canEdit={hasPermission(context, "catalog.write")}
        onCreate={createUnitAction.bind(null, tenant)}
        onUpdate={updateUnitAction.bind(null, tenant)}
      />
    </>
  );
}
