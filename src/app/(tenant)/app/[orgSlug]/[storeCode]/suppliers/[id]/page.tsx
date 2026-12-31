import { notFound } from "next/navigation";
import { hasPermission } from "@/core/auth/permissions";
import { getRequestContext } from "@/core/context";
import { SupplierScreen } from "@/modules/parties";

export default async function SupplierPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string; storeCode: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { orgSlug, storeCode, id } = await params;
  const context = await getRequestContext(orgSlug, storeCode);
  if (!hasPermission(context, "party.read")) notFound();
  return <SupplierScreen context={context} supplierId={id} searchParams={await searchParams} />;
}
