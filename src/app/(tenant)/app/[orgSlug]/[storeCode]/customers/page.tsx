import { notFound } from "next/navigation";
import { hasPermission } from "@/core/auth/permissions";
import { getRequestContext } from "@/core/context";
import { CustomersScreen, getPartyFigures } from "@/modules/parties";

export default async function CustomersPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string; storeCode: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { orgSlug, storeCode } = await params;
  const context = await getRequestContext(orgSlug, storeCode);
  if (!hasPermission(context, "party.read")) notFound();
  return (
    <CustomersScreen
      context={context}
      searchParams={await searchParams}
      figures={(ids) => getPartyFigures(context, "customer", ids)}
    />
  );
}
