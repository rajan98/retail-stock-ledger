import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from "@/components/ui/card";
import { ChangePasswordForm } from "@/core/auth/components/change-password-form";
import { getAuth } from "@/core/auth/provider";

export const metadata: Metadata = { title: "Change password · Retail Stock Ledger" };

export default async function ChangePasswordPage() {
  // Changing the password rotates the session and re-renders this page in the same request. Only `cookies()`
  // has the new session cookie then; `headers()` (and so `requireUserPage`) still has the revoked one.
  const cookie = (await cookies()).toString();
  const session = await getAuth().getSession(new Headers({ cookie }));
  if (!session) redirect("/login");

  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <h1 className="font-heading text-xl font-semibold">Change password</h1>
          <CardDescription>{session.email}</CardDescription>
        </CardHeader>
        <CardContent>
          <ChangePasswordForm />
        </CardContent>
        <CardFooter className="justify-center">
          <Link href="/app" className="underline underline-offset-4">
            Back to the app
          </Link>
        </CardFooter>
      </Card>
    </main>
  );
}
