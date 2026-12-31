import { notFound } from "next/navigation";
import { hasPermission } from "@/core/auth/permissions";
import { getRequestContext } from "@/core/context";
import { CustomerScreen } from "@/modules/parties";

export default async function CustomerPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string; storeCode: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { orgSlug, storeCode, id } = await params;
  const context = await getRequestContext(orgSlug, storeCode);
  if (!hasPermission(context, "party.read")) notFound();
  return <CustomerScreen context={context} customerId={id} searchParams={await searchParams} />;
}
