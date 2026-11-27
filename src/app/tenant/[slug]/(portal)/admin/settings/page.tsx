import { Suspense } from "react";
import { connection } from "next/server";
import { CampusSettingsForm } from "@/components/school-admin/campus-settings-form";
import { requireTenantSession } from "@/lib/auth/dal";
import { getAppDomainConfig } from "@/lib/env";
import { getCampusSettingsData } from "@/lib/school-admin/queries";

async function CampusSettingsContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/settings",
  });

  const [data, { rootDomain }] = await Promise.all([
    getCampusSettingsData(ctx),
    Promise.resolve(getAppDomainConfig()),
  ]);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Campus Settings</h1>
        <p className="text-sm text-muted-foreground">
          Update {ctx.tenant.name} profile, Pakistani EMIS/registration
          details, Morning/Evening shifts, and campus branding.
        </p>
      </div>

      <CampusSettingsForm
        tenant={data.tenant}
        plan={data.plan}
        r2Configured={data.r2Configured}
        rootDomain={rootDomain}
      />
    </div>
  );
}

export default function CampusSettingsPage(props: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="h-80 animate-pulse rounded-xl bg-card border border-border" />
      }
    >
      <CampusSettingsContent params={props.params} />
    </Suspense>
  );
}

