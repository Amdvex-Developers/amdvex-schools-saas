import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import { PortalShell } from "@/components/layout/portal-shell";
import { requireTenantSession } from "@/lib/auth/dal";
import { formatTenantDisplayHost, toTenantHref } from "@/lib/tenant/host";
import {
  getRequestOriginInfo,
  getTenantBasePath,
} from "@/lib/tenant/server-routing";

async function AuthorizedTenantShell({
  params,
  children,
}: {
  params: Promise<{ slug: string }>;
  children: ReactNode;
}) {
  await connection();
  const { slug } = await params;
  const [ctx, origin, basePath] = await Promise.all([
    requireTenantSession(slug),
    getRequestOriginInfo(),
    getTenantBasePath(slug),
  ]);

  const badgeLabel =
    ctx.subscription.reason === "trial"
      ? `Trial (${ctx.subscription.daysRemaining}d)`
      : `Active (${ctx.subscription.daysRemaining}d)`;

  const displayHost = formatTenantDisplayHost({
    slug: ctx.tenant.slug,
    activeHost: origin.activeHost,
    configuredRootDomain: origin.configuredRootDomain,
    useSubdomains: origin.useSubdomains,
  });

  return (
    <PortalShell
      workspaceName={ctx.tenant.name}
      workspaceSublabel={displayHost}
      accentColor={ctx.tenant.primary_color}
      userName={ctx.profile.full_name}
      userEmail={ctx.email}
      role={ctx.membership.role}
      subscriptionBadge={{
        label: badgeLabel,
        variant: ctx.subscription.isExpiringSoon ? "warning" : "success",
      }}
      signOutRedirect={toTenantHref("/login", basePath)}
    >
      {children}
    </PortalShell>
  );
}

export default function TenantPortalLayout(props: {
  params: Promise<{ slug: string }>;
  children: ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center p-6">
          <div className="h-40 w-full max-w-4xl animate-pulse rounded-xl bg-card border border-border" />
        </div>
      }
    >
      <AuthorizedTenantShell params={props.params}>
        {props.children}
      </AuthorizedTenantShell>
    </Suspense>
  );
}

