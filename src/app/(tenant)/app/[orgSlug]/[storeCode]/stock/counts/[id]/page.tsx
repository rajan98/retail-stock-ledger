import { notFound } from "next/navigation";
import { hasPermission } from "@/core/auth/permissions";
import { getRequestContext } from "@/core/context";
import { CountScreen } from "@/modules/inventory";

export default async function StockCountPage({
  params,
}: {
  params: Promise<{ orgSlug: string; storeCode: string; id: string }>;
}) {
  const { orgSlug, storeCode, id } = await params;
  const context = await getRequestContext(orgSlug, storeCode);
  if (!hasPermission(context, "stock.read")) notFound();
  return <CountScreen context={context} id={id} />;
}
