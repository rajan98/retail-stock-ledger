import { notFound } from "next/navigation";
import { hasPermission } from "@/core/auth/permissions";
import { getRequestContext } from "@/core/context";
import { NewAdjustmentScreen } from "@/modules/inventory";

export default async function NewAdjustmentPage({
  params,
}: {
  params: Promise<{ orgSlug: string; storeCode: string }>;
}) {
  const { orgSlug, storeCode } = await params;
  const context = await getRequestContext(orgSlug, storeCode);
  if (!hasPermission(context, "stock.adjust")) notFound();
  return <NewAdjustmentScreen context={context} />;
}
