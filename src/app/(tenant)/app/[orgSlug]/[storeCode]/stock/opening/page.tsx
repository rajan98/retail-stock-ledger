import { notFound } from "next/navigation";
import { hasPermission } from "@/core/auth/permissions";
import { getRequestContext } from "@/core/context";
import { OpeningStockScreen } from "@/modules/inventory";

export default async function OpeningStockPage({
  params,
}: {
  params: Promise<{ orgSlug: string; storeCode: string }>;
}) {
  const { orgSlug, storeCode } = await params;
  const context = await getRequestContext(orgSlug, storeCode);
  if (!hasPermission(context, "stock.adjust")) notFound();
  return <OpeningStockScreen context={context} />;
}
