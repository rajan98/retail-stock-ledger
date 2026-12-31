import { notFound } from "next/navigation";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { getRequestContext } from "@/core/context";

export default async function OverviewPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getRequestContext(orgSlug);
  if (context.role !== "owner" && context.role !== "admin") notFound();

  return (
    <>
      <PageHeader title="Overview" description={`All stores of ${context.orgName}`} />
      <EmptyState title="Nothing to show yet" description="Consolidated figures for all stores will appear here." />
    </>
  );
}
