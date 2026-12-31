import { notFound } from "next/navigation";
import { hasPermission } from "@/core/auth/permissions";
import { getRequestContext } from "@/core/context";
import { ItemScreen } from "@/modules/catalog";

export default async function ItemPage({
  params,
}: {
  params: Promise<{ orgSlug: string; storeCode: string; itemId: string }>;
}) {
  const { orgSlug, storeCode, itemId } = await params;
  const context = await getRequestContext(orgSlug, storeCode);
  if (!hasPermission(context, "catalog.read")) notFound();
  return <ItemScreen context={context} itemId={itemId} />;
}
