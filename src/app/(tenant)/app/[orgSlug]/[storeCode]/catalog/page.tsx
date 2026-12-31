import { redirect } from "next/navigation";

export default async function CatalogPage({ params }: { params: Promise<{ orgSlug: string; storeCode: string }> }) {
  const { orgSlug, storeCode } = await params;
  redirect(`/app/${orgSlug}/${storeCode}/catalog/brands`);
}
