import { parseTableParams } from "@/components/shared/data-table/search-params";
import { AuditTable, listAuditActions, listAuditLogs, PLATFORM_PAGE_SIZE } from "@/modules/platform-admin";
import { loadOrg } from "../load-org";

export default async function OrganizationAuditPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { orgId } = await params;
  const { actor } = await loadOrg(orgId);
  const { page, filters } = parseTableParams(await searchParams, { filterKeys: ["action"] });
  const [{ rows, total }, actions] = await Promise.all([
    listAuditLogs(actor, { orgId, action: filters.action, page }),
    listAuditActions(actor, orgId),
  ]);

  return <AuditTable rows={rows} totalCount={total} pageSize={PLATFORM_PAGE_SIZE} actions={actions} />;
}
