import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { landingPath, LAST_STORE_COOKIE } from "@/components/layout/store-path";
import { listAccessibleStores, requireUserPage } from "@/core/context";

export default async function AppHomePage() {
  const user = await requireUserPage();
  const orgs = await listAccessibleStores(user.db, user.userId);
  const lastStore = (await cookies()).get(LAST_STORE_COOKIE)?.value;
  redirect(landingPath(orgs, lastStore, user.platformRole === "super_admin"));
}
