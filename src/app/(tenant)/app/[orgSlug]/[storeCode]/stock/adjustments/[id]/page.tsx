import { notFound } from "next/navigation";
import { hasPermission } from "@/core/auth/permissions";
import { getRequestContext } from "@/core/context";
import { AdjustmentScreen } from "@/modules/inventory";

export default async function AdjustmentPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string; storeCode: string; id: string }>;
  searchParams: Promise<{ edit?: string }>;
}) {
  const { orgSlug, storeCode, id } = await params;
  const context = await getRequestContext(orgSlug, storeCode);
  if (!hasPermission(context, "stock.read")) notFound();
  return <AdjustmentScreen context={context} id={id} edit={(await searchParams).edit === "1"} />;
}
