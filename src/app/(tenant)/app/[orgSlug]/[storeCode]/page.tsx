import { LayoutDashboardIcon } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { getRequestContext } from "@/core/context";

export default async function StoreDashboardPage({
  params,
}: {
  params: Promise<{ orgSlug: string; storeCode: string }>;
}) {
  const { orgSlug, storeCode } = await params;
  const context = await getRequestContext(orgSlug, storeCode);

  return (
    <>
      <PageHeader title="Dashboard" description={context.storeName} />
      <EmptyState
        icon={LayoutDashboardIcon}
        title="Nothing to show yet"
        description="Sales, stock and dues will appear here."
      />
    </>
  );
}
