import { z } from "zod";
import { parseTableParams } from "@/components/shared/data-table/search-params";
import { PageHeader } from "@/components/shared/page-header";
import { requireSuperAdminPage } from "@/core/context";
import {
  AuditTable,
  listAuditActions,
  listAuditLogs,
  listOrgOptions,
  PLATFORM_PAGE_SIZE,
} from "@/modules/platform-admin";

export default async function PlatformAuditPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireSuperAdminPage();
  const { page, filters } = parseTableParams(await searchParams, { filterKeys: ["action", "org"] });
  const orgId = z.uuid().safeParse(filters.org).data;
  const [{ rows, total }, actions, orgs] = await Promise.all([
    listAuditLogs(user, { orgId, action: filters.action, page }),
    listAuditActions(user),
    listOrgOptions(user),
  ]);

  return (
    <>
      <PageHeader title="Audit" description="Latest changes across the platform." />
      <AuditTable rows={rows} totalCount={total} pageSize={PLATFORM_PAGE_SIZE} actions={actions} orgs={orgs} />
    </>
  );
}
