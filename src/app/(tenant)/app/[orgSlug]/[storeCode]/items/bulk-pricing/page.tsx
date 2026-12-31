import { notFound } from "next/navigation";
import { hasPermission } from "@/core/auth/permissions";
import { getRequestContext } from "@/core/context";
import { BulkPricingScreen } from "@/modules/catalog";

export default async function BulkPricingPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string; storeCode: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { orgSlug, storeCode } = await params;
  const context = await getRequestContext(orgSlug, storeCode);
  if (!hasPermission(context, "catalog.read") || !hasPermission(context, "catalog.write")) notFound();
  return <BulkPricingScreen context={context} searchParams={await searchParams} />;
}
