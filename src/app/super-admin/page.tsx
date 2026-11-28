import { Suspense } from "react";
import { connection } from "next/server";
import { PortalShell } from "@/components/layout/portal-shell";
import { SuperAdminDashboard } from "@/components/super-admin/super-admin-dashboard";
import { requireSuperAdmin } from "@/lib/auth/dal";
import { getSuperAdminOverviewData } from "@/lib/super-admin/queries";
import { getRequestOriginInfo } from "@/lib/tenant/server-routing";

async function SuperAdminWorkspace() {
  await connection();
  const ctx = await requireSuperAdmin("/super-admin");
  const [overview, origin] = await Promise.all([
    getSuperAdminOverviewData(),
    getRequestOriginInfo(),
  ]);

  return (
    <PortalShell
      workspaceName="Amdvex SaaS Platform"
      workspaceSublabel="Root Domain • Super Admin"
      userName={ctx.profile.full_name}
      userEmail={ctx.email}
      role="super_admin"
      isSuperAdmin
      superAdminSchools={overview.schools.map((s) => ({
        slug: s.slug,
        name: s.name,
      }))}
      signOutRedirect="/login"
    >
      <SuperAdminDashboard
        data={overview}
        rootDomain={origin.configuredRootDomain}
        activeHost={origin.activeHost}
        protocol={origin.protocol}
        useSubdomains={origin.useSubdomains}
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
