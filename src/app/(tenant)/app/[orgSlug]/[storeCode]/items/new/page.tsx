import { notFound } from "next/navigation";
import { hasPermission } from "@/core/auth/permissions";
import { getRequestContext } from "@/core/context";
import { NewItemScreen } from "@/modules/catalog";

export default async function NewItemPage({ params }: { params: Promise<{ orgSlug: string; storeCode: string }> }) {
  const { orgSlug, storeCode } = await params;
  const context = await getRequestContext(orgSlug, storeCode);
  if (!hasPermission(context, "catalog.read") || !hasPermission(context, "catalog.write")) notFound();
  return <NewItemScreen context={context} />;
}
