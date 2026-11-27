import { Suspense } from "react";
import { connection } from "next/server";
import { PortalShell } from "@/components/layout/portal-shell";
import { SuperAdminDashboard } from "@/components/super-admin/super-admin-dashboard";
import { requireSuperAdmin } from "@/lib/auth/dal";
import { getAppDomainConfig } from "@/lib/env";
import { getSuperAdminOverviewData } from "@/lib/super-admin/queries";

async function SuperAdminWorkspace() {
  await connection();
  const ctx = await requireSuperAdmin("/super-admin");
  const overview = await getSuperAdminOverviewData();
  const { rootDomain, protocol } = getAppDomainConfig();

  return (
    <PortalShell
      workspaceName="Amdvex SaaS Platform"
      workspaceSublabel="Root Domain • Super Admin"
      userName={ctx.profile.full_name}
      userEmail={ctx.email}
      role="super_admin"
      signOutRedirect="/login"
    >
      <SuperAdminDashboard
        data={overview}
        rootDomain={rootDomain}
        protocol={protocol}
      />
    </PortalShell>
  );
}

export default function SuperAdminPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen p-8">
          <div className="h-64 animate-pulse rounded-xl bg-card border border-border" />
        </div>
      }
    >
      <SuperAdminWorkspace />
    </Suspense>
  );
}
