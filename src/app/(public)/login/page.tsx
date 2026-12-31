import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from "@/components/ui/card";
import { LoginForm } from "@/core/auth/components/login-form";
import { getUserContext } from "@/core/context";

export const metadata: Metadata = { title: "Sign in · Retail Stock Ledger" };

export default async function LoginPage() {
  if (await getUserContext()) redirect("/app");

  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <h1 className="font-heading text-xl font-semibold">Retail Stock Ledger</h1>
          <CardDescription>Sign in to your account</CardDescription>
        </CardHeader>
        <CardContent>
          <LoginForm />
        </CardContent>
        <CardFooter className="justify-center">
          <p className="text-muted-foreground">Forgot your password? Ask your administrator.</p>
        </CardFooter>
      </Card>
    </main>
  );
}
