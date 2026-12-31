import type { Metadata } from "next";
import Link from "next/link";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import type { ReactNode } from "react";
import { SectionTabs } from "@/components/shared/section-tabs";
import { Button } from "@/components/ui/button";
import { signOutAction } from "@/core/auth/actions";
import { requireSuperAdminPage } from "@/core/context";

export const metadata: Metadata = { title: "Platform console · Retail Stock Ledger" };

const SECTIONS = [
  { href: "/platform/orgs", label: "Organizations" },
  { href: "/platform/users", label: "Users" },
  { href: "/platform/audit", label: "Audit" },
];

// Layouts are not re-run on every navigation, so each page calls `requireSuperAdminPage` too.
export default async function PlatformLayout({ children }: { children: ReactNode }) {
  await requireSuperAdminPage();

  return (
    <NuqsAdapter>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2 md:px-6 print:hidden">
        <Link href="/platform" className="font-semibold">
          RSL · Platform console
        </Link>
        <div className="flex items-center gap-2">
          <Button variant="ghost" asChild>
            <Link href="/app">Back to app</Link>
          </Button>
          <form action={signOutAction}>
            <Button type="submit" variant="outline">
              Log out
            </Button>
          </form>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 p-4 md:p-6">
        <SectionTabs label="Platform console" items={SECTIONS} />
        {children}
      </main>
    </NuqsAdapter>
  );
}
