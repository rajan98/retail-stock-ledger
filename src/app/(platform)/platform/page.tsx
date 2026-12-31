import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { requireSuperAdminPage } from "@/core/context";
import { ORG_STATUSES } from "@/core/tenancy/types";
import { getOrgStatusCounts } from "@/modules/platform-admin";

export default async function PlatformHomePage() {
  const user = await requireSuperAdminPage();
  const counts = await getOrgStatusCounts(user);
  const total = ORG_STATUSES.reduce((sum, status) => sum + counts[status], 0);

  return (
    <>
      <PageHeader
        title="Platform"
        description={`${total} ${total === 1 ? "organization" : "organizations"}`}
        actions={
          <Button asChild>
            <Link href="/platform/orgs/new">New organization</Link>
          </Button>
        }
      />
      <ul className="grid gap-4 sm:grid-cols-3">
        {ORG_STATUSES.map((status) => (
          <li key={status}>
            <Link href={`/platform/orgs?status=${status}`} className="block rounded-xl">
              <Card>
                <CardHeader>
                  <StatusBadge status={status} />
                </CardHeader>
                <CardContent className="text-3xl font-semibold tabular-nums">{counts[status]}</CardContent>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
