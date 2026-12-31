import { notFound } from "next/navigation";
import { hasPermission } from "@/core/auth/permissions";
import { getRequestContext } from "@/core/context";
import { OpeningBalancesScreen } from "@/modules/parties";

export default async function OpeningBalancesPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string; storeCode: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { orgSlug, storeCode } = await params;
  const context = await getRequestContext(orgSlug, storeCode);
  if (!hasPermission(context, "party.read") || !hasPermission(context, "org.settings.manage")) notFound();
  return <OpeningBalancesScreen context={context} searchParams={await searchParams} />;
}
