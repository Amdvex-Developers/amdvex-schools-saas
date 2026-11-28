import { Suspense } from "react";
import { connection } from "next/server";
import { BrokerPortal } from "@/components/broker/broker-portal";
import { PortalShell } from "@/components/layout/portal-shell";
import { requireBrokerSession } from "@/lib/auth/dal";
import { getBrokerPortalData } from "@/lib/brokers/queries";

async function BrokerWorkspace({
  searchParams,
}: {
  searchParams: Promise<{ brokerId?: string }>;
}) {
  await connection();
  const params = await searchParams;
  const ctx = await requireBrokerSession({ inspectBrokerId: params.brokerId });
  const data = await getBrokerPortalData(ctx);

  return (
    <PortalShell
      workspaceName="Amdvex Partner Portal"
      workspaceSublabel={
        ctx.broker
          ? `Referral Code: ${ctx.broker.referral_code}`
          : "Broker Inspection"
      }
      userName={ctx.profile.full_name}
      userEmail={ctx.email}
      role="broker"
      isSuperAdmin={ctx.isSuperAdminPreview}
      signOutRedirect="/login"
    >
      <BrokerPortal data={data} isSuperAdminPreview={ctx.isSuperAdminPreview} />
    </PortalShell>
  );
}

export default function BrokerPage(props: {
  searchParams: Promise<{ brokerId?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">
          Loading Partner Broker portal...
        </div>
      }
    >
      <BrokerWorkspace searchParams={props.searchParams} />
    </Suspense>
  );
}

