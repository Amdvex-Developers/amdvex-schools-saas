import { Suspense } from "react";
import { connection } from "next/server";
import { WhatsAppIntegrationCard } from "@/components/comms/whatsapp-integration-card";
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

      <div className="space-y-3 pt-2">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">
            WhatsApp Integration &amp; Automated Absent Alerts
          </h2>
          <p className="text-xs text-muted-foreground">
            Link your school&apos;s WhatsApp via QR Code Scan (No API) or
            Official Meta Cloud API, and customize automated absent alert
            templates.
          </p>
        </div>
        <WhatsAppIntegrationCard
          id="whatsapp-integration"
          slug={ctx.tenant.slug}
          schoolName={ctx.tenant.name}
          schoolPhone={ctx.tenant.phone}
          config={data.whatsappConfig}
        />
      </div>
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

