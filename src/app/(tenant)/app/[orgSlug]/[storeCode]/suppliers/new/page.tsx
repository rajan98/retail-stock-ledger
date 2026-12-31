import { notFound } from "next/navigation";
import { hasPermission } from "@/core/auth/permissions";
import { getRequestContext } from "@/core/context";
import { NewSupplierScreen } from "@/modules/parties";

export default async function NewSupplierPage({ params }: { params: Promise<{ orgSlug: string; storeCode: string }> }) {
  const { orgSlug, storeCode } = await params;
  const context = await getRequestContext(orgSlug, storeCode);
  if (!hasPermission(context, "party.read") || !hasPermission(context, "supplier.write")) notFound();
  return <NewSupplierScreen context={context} />;
}
