import { notFound } from "next/navigation";
import { hasPermission } from "@/core/auth/permissions";
import { getRequestContext } from "@/core/context";
import { StockCardScreen } from "@/modules/inventory";

export default async function StockCardPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string; storeCode: string; itemId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { orgSlug, storeCode, itemId } = await params;
  const context = await getRequestContext(orgSlug, storeCode);
  if (!hasPermission(context, "stock.read")) notFound();
  return <StockCardScreen context={context} itemId={itemId} searchParams={await searchParams} />;
}
