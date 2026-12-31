import { notFound } from "next/navigation";
import { hasPermission } from "@/core/auth/permissions";
import { getRequestContext } from "@/core/context";
import { ItemsScreen } from "@/modules/catalog";
import { getOnHandQuantities, listLowStockItemIds } from "@/modules/inventory";

export default async function ItemsPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string; storeCode: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { orgSlug, storeCode } = await params;
  const context = await getRequestContext(orgSlug, storeCode);
  if (!hasPermission(context, "catalog.read")) notFound();
  const stock = hasPermission(context, "stock.read")
    ? {
        onHand: (itemIds: string[]) => getOnHandQuantities(context, itemIds),
        lowStockItemIds: () => listLowStockItemIds(context),
      }
    : undefined;
  return <ItemsScreen context={context} searchParams={await searchParams} stock={stock} />;
}
