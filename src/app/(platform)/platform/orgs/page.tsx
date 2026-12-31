import Link from "next/link";
import { parseTableParams } from "@/components/shared/data-table/search-params";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { requireSuperAdminPage } from "@/core/context";
import { ORG_STATUSES } from "@/core/tenancy/types";
import { OrganizationsTable, PLATFORM_PAGE_SIZE } from "@/modules/platform-admin";
import { listOrganizations } from "@/modules/tenancy";

export default async function OrganizationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireSuperAdminPage();
  const { page, sort, search, filters } = parseTableParams(await searchParams, {
    sortableIds: ["name", "createdAt"],
    filterKeys: ["status"],
  });
  const { rows, total } = await listOrganizations(user, {
    search,
    status: ORG_STATUSES.find((status) => status === filters.status),
    page,
    pageSize: PLATFORM_PAGE_SIZE,
    sort: sort?.id === "createdAt" ? "createdAt" : "name",
    dir: sort?.desc ? "desc" : "asc",
  });

  return (
    <>
      <PageHeader
        title="Organizations"
        actions={
          <Button asChild>
            <Link href="/platform/orgs/new">New organization</Link>
          </Button>
        }
      />
      <OrganizationsTable rows={rows} totalCount={total} pageSize={PLATFORM_PAGE_SIZE} />
    </>
  );
}
