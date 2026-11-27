import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { ShieldCheck } from "lucide-react";
import { LoginForm } from "@/components/auth/login-form";
import { SubdomainLauncher } from "@/components/landing/subdomain-launcher";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { signInSuperAdminAction } from "@/lib/auth/actions";
import { getAppDomainConfig } from "@/lib/env";

async function LoginContent({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  await connection();
  const params = await searchParams;
  const nextPath =
    params.next && params.next.startsWith("/") ? params.next : "/super-admin";
  const { rootDomain, protocol } = getAppDomainConfig();

  return (
    <div className="w-full max-w-md space-y-6">
      <Card className="shadow-sm">
        <CardHeader className="space-y-2 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <CardTitle className="text-xl">Platform Super Admin Login</CardTitle>
          <CardDescription>
            Sign in to manage onboarded schools, monthly PKR plans, and SMS/WhatsApp
            quotas.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <LoginForm
            action={signInSuperAdminAction}
            nextPath={nextPath}
            submitLabel="Sign In to Super Admin"
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Looking for a School Portal?</CardTitle>
          <CardDescription className="text-xs">
            Principals, accountants, teachers, and parents must sign in through their
            school subdomain.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <SubdomainLauncher rootDomain={rootDomain} protocol={protocol} />
        </CardContent>
      </Card>

      <p className="text-center text-xs text-muted-foreground">
        <Link href="/" className="hover:underline">
          ← Back to Amdvex Home
        </Link>
      </p>
    </div>
  );
}

export default function RootLoginPage(props: PageProps<"/login">) {
  return (
    <main className="flex min-h-screen items-center justify-center p-4 sm:p-6">
      <Suspense
        fallback={
          <Card className="h-96 w-full max-w-md animate-pulse bg-card" />
        }
      >
        <LoginContent searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}

