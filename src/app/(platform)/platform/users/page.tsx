import { parseTableParams } from "@/components/shared/data-table/search-params";
import { PageHeader } from "@/components/shared/page-header";
import { USER_STATUSES } from "@/core/auth/types";
import { requireSuperAdminPage } from "@/core/context";
import { listPlatformUsers, PLATFORM_PAGE_SIZE, PlatformUsersTable } from "@/modules/platform-admin";

export default async function PlatformUsersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireSuperAdminPage();
  const { page, search, filters } = parseTableParams(await searchParams, { filterKeys: ["status"] });
  const { rows, total } = await listPlatformUsers(user, {
    search,
    status: USER_STATUSES.find((status) => status === filters.status),
    page,
  });

  return (
    <>
      <PageHeader title="Users" description="Every account on the platform." />
      <PlatformUsersTable rows={rows} totalCount={total} pageSize={PLATFORM_PAGE_SIZE} />
    </>
  );
}
