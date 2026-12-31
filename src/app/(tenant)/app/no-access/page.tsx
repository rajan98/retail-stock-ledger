import { StoreIcon } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { signOutAction } from "@/core/auth/actions";
import { listAccessibleStores, requireUserPage } from "@/core/context";

export default async function NoAccessPage() {
  const user = await requireUserPage();
  const orgs = await listAccessibleStores(user.db, user.userId);
  if (orgs.some((org) => org.stores.length > 0)) redirect("/app");

  // Owners and admins of an organization without stores can still open its settings and create one.
  const manageable = orgs.filter((org) => org.role === "owner" || org.role === "admin");

  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center gap-4 p-6">
      <EmptyState
        icon={StoreIcon}
        title="No store to open"
        description={
          manageable.length > 0
            ? "Your organization has no active store yet. Open its settings to add one."
            : "Your account has no access to any store. Ask your administrator."
        }
        action={
          <div className="flex flex-wrap justify-center gap-2">
            {manageable.map((org) => (
              <Button key={org.orgId} asChild>
                <Link href={`/app/${org.orgSlug}/settings`}>{org.orgName} settings</Link>
              </Button>
            ))}
            <form action={signOutAction}>
              <Button type="submit" variant="outline">
                Log out
              </Button>
            </form>
          </div>
        }
      />
    </main>
  );
}
