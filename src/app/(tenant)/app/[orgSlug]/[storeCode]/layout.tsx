import type { ReactNode } from "react";
import { RememberStore } from "@/components/layout/remember-store";
import { getRequestContext } from "@/core/context";

export default async function StoreLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ orgSlug: string; storeCode: string }>;
}) {
  const { orgSlug, storeCode } = await params;
  // 404 for a store the user cannot open. Pages under here still build their own context.
  await getRequestContext(orgSlug, storeCode);

  return (
    <>
      <RememberStore orgSlug={orgSlug} storeCode={storeCode} />
      {children}
    </>
  );
}
