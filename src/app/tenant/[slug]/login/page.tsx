import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { GraduationCap, MapPin } from "lucide-react";
import { LoginForm } from "@/components/auth/login-form";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { signInTenantAction } from "@/lib/auth/actions";
import { hasSupabaseEnv } from "@/lib/env";
import { getPublicTenantBranding } from "@/lib/tenant/context";
import { formatTenantDisplayHost, toTenantHref } from "@/lib/tenant/host";
import {
  getRequestOriginInfo,
  getTenantBasePath,
} from "@/lib/tenant/server-routing";

async function TenantLoginContent({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ next?: string }>;
}) {
  await connection();
  const [{ slug }, query, origin, basePath] = await Promise.all([
    params,
    searchParams,
    getRequestOriginInfo(),
    getTenantBasePath(
      (await params).slug
    ),
  ]);
  const displayHost = formatTenantDisplayHost({
    slug,
    activeHost: origin.activeHost,
    configuredRootDomain: origin.configuredRootDomain,
    useSubdomains: origin.useSubdomains,
  });
  const nextPath =
    query.next && query.next.startsWith("/") ? query.next : undefined;

  const branding = hasSupabaseEnv()
    ? await getPublicTenantBranding(slug)
    : null;

  if (hasSupabaseEnv() && !branding) {
    notFound();
  }

  const schoolName = branding?.name ?? `${slug.toUpperCase()} Campus`;
  const accentColor = branding?.primary_color ?? "#0f766e";
  const boundAction = signInTenantAction.bind(null, slug);

  return (
    <div className="w-full max-w-md space-y-5">
      <Card className="overflow-hidden shadow-sm">
        <div className="h-1.5 w-full" style={{ backgroundColor: accentColor }} />
        <CardHeader className="space-y-2 text-center">
          <div
            className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl text-white"
            style={{ backgroundColor: accentColor }}
          >
            <GraduationCap className="h-6 w-6" />
          </div>
          <div className="flex justify-center">
            <Badge variant="outline" className="font-mono text-[11px]">
              {displayHost}
            </Badge>
          </div>
          <CardTitle className="text-xl">{schoolName}</CardTitle>
          <CardDescription className="flex items-center justify-center gap-1">
            {branding ? (
              <>
                <MapPin className="h-3.5 w-3.5" />
                {branding.city}, {branding.province}
              </>
            ) : (
              "Principal • Accountant • Teacher • Parent Portal"
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <LoginForm
            action={boundAction}
            nextPath={nextPath}
            submitLabel="Sign In to School Portal"
            accentColor={accentColor}
          />
          <div className="rounded-lg bg-secondary/70 p-3 text-xs text-muted-foreground">
            Role-based routing automatically directs you to Principal Admin,
            Accountant POS, Teacher Hub, or Parent Portal.
          </div>
        </CardContent>
      </Card>

      <p className="text-center text-xs text-muted-foreground">
        <Link href={toTenantHref("/", basePath)} className="hover:underline">
          ← Back to {schoolName}
        </Link>
      </p>
    </div>
  );
}

export default function TenantLoginPage(props: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ next?: string }>;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center p-4 sm:p-6">
      <Suspense
        fallback={
          <Card className="h-96 w-full max-w-md animate-pulse bg-card" />
        }
      >
        <TenantLoginContent
          params={props.params}
          searchParams={props.searchParams}
        />
      </Suspense>
    </main>
  );
}

