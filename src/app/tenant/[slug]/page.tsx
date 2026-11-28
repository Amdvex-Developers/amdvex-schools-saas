import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import {
  ArrowRight,
  GraduationCap,
  LockKeyhole,
  MapPin,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  getSessionUser,
  getTenantMembershipForUser,
  getUserProfile,
} from "@/lib/auth/dal";
import { hasSupabaseEnv } from "@/lib/env";
import {
  getPublicTenantBranding,
  getTenantBySlug,
} from "@/lib/tenant/context";
import { formatTenantDisplayHost, toTenantHref } from "@/lib/tenant/host";
import {
  getRequestOriginInfo,
  getTenantBasePath,
} from "@/lib/tenant/server-routing";
import {
  evaluateSubscriptionStatus,
  getRoleHomePath,
} from "@/lib/tenant/subscription";

async function TenantHomeContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  const [origin, basePath, brandingIfConfigured, userIfConfigured] =
    await Promise.all([
      getRequestOriginInfo(),
      getTenantBasePath(slug),
      hasSupabaseEnv() ? getPublicTenantBranding(slug) : Promise.resolve(null),
      hasSupabaseEnv() ? getSessionUser() : Promise.resolve(null),
    ]);
  const displayHost = formatTenantDisplayHost({
    slug,
    activeHost: origin.activeHost,
    configuredRootDomain: origin.configuredRootDomain,
    useSubdomains: origin.useSubdomains,
  });

  if (!hasSupabaseEnv()) {
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <Badge variant="outline">Portal Active: {displayHost}</Badge>
              <Badge variant="warning">Database Pending</Badge>
            </div>
            <CardTitle className="text-2xl pt-2">
              School Portal Routing Active
            </CardTitle>
            <CardDescription>
              Next.js Proxy successfully routed <code>{displayHost}</code> to
              its isolated tenant workspace.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Add your Supabase project credentials to <code>.env.local</code> and run{" "}
              <code>npm run db:seed</code> to load live school branding and role logins.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button asChild>
                <Link href={toTenantHref("/login", basePath)}>
                  Preview School Login
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/">Back to Root Domain</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const branding = brandingIfConfigured;
  if (!branding) {
    notFound();
  }

  if (userIfConfigured) {
    const [tenant, profile] = await Promise.all([
      getTenantBySlug(slug),
      getUserProfile(userIfConfigured.id),
    ]);
    if (tenant) {
      if (profile?.is_super_admin) {
        redirect(toTenantHref("/dashboard", basePath));
      }
      const membership = await getTenantMembershipForUser(
        tenant.id,
        userIfConfigured.id
      );
      if (membership) {
        const sub = evaluateSubscriptionStatus(tenant);
        if (sub.isLocked) {
          redirect(toTenantHref("/subscription-locked", basePath));
        }
        redirect(toTenantHref(getRoleHomePath(membership.role), basePath));
      }
    }
  }

  const subscription = evaluateSubscriptionStatus({
    status: branding.status,
    subscription_ends_at: branding.subscription_ends_at,
  });

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Card className="overflow-hidden">
        <div
          className="h-2 w-full"
          style={{ backgroundColor: branding.primary_color }}
        />
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge variant="outline" className="font-mono text-xs">
              {displayHost}
            </Badge>
            <Badge variant={subscription.isLocked ? "destructive" : "success"}>
              {subscription.isLocked ? "Subscription Locked" : "Campus Portal Online"}
            </Badge>
          </div>
          <div className="flex items-center gap-3">
            <div
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-white"
              style={{ backgroundColor: branding.primary_color }}
            >
              <GraduationCap className="h-6 w-6" />
            </div>
            <div>
              <CardTitle className="text-2xl">{branding.name}</CardTitle>
              <CardDescription className="flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5" />
                {branding.city}, {branding.province}
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {subscription.isLocked ? (
            <Alert variant="destructive">
              <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="space-y-1">
                <p className="font-medium">{subscription.noticeTitle}</p>
                <p className="text-xs">{subscription.noticeMessage}</p>
              </div>
            </Alert>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-border p-4 space-y-1">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <ShieldCheck className="h-4 w-4 text-primary" />
                Staff & Administration
              </p>
              <p className="text-xs text-muted-foreground">
                Principal, Fee Accountant (Cash POS), and Morning/Evening Teachers.
              </p>
            </div>
            <div className="rounded-xl border border-border p-4 space-y-1">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <Users className="h-4 w-4 text-primary" />
                Parents & Guardians
              </p>
              <p className="text-xs text-muted-foreground">
                View linked siblings, attendance, result cards, and pay challans via
                JazzCash or EasyPaisa.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <Button
              asChild
              size="lg"
              style={{ backgroundColor: branding.primary_color }}
            >
              <Link href={toTenantHref("/login", basePath)}>
                Sign In to Campus Portal
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export default function TenantHomePage(props: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <main className="min-h-screen flex items-center justify-center p-4 sm:p-8">
      <Suspense
        fallback={
          <Card className="h-72 w-full max-w-2xl animate-pulse bg-card" />
        }
      >
        <TenantHomeContent params={props.params} />
      </Suspense>
    </main>
  );
}

