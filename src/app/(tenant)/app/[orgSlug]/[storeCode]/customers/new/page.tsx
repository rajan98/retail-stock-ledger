import { notFound } from "next/navigation";
import { hasPermission } from "@/core/auth/permissions";
import { getRequestContext } from "@/core/context";
import { NewCustomerScreen } from "@/modules/parties";

export default async function NewCustomerPage({ params }: { params: Promise<{ orgSlug: string; storeCode: string }> }) {
  const { orgSlug, storeCode } = await params;
  const context = await getRequestContext(orgSlug, storeCode);
  if (!hasPermission(context, "party.read") || !hasPermission(context, "customer.write")) notFound();
  return <NewCustomerScreen context={context} />;
}
