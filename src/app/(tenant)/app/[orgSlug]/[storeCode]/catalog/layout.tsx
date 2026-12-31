import type { ReactNode } from "react";
import { SectionTabs } from "@/components/shared/section-tabs";

const SECTIONS = [
  { path: "brands", label: "Brands" },
  { path: "categories", label: "Categories" },
  { path: "groups", label: "Groups" },
  { path: "units", label: "Units" },
];

// Navigation only: every page checks its own permission.
export default async function CatalogLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ orgSlug: string; storeCode: string }>;
}) {
  const { orgSlug, storeCode } = await params;
  const items = SECTIONS.map(({ path, label }) => ({ href: `/app/${orgSlug}/${storeCode}/catalog/${path}`, label }));

  return (
    <>
      <SectionTabs label="Catalog" items={items} />
      {children}
    </>
  );
}
