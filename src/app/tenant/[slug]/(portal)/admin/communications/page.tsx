import { Suspense } from "react";
import { connection } from "next/server";
import { CommunicationsHub } from "@/components/comms/communications-hub";
import { requireTenantSession } from "@/lib/auth/dal";
import { getCommunicationsWorkspaceData } from "@/lib/comms/queries";

async function CommunicationsContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;

  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/communications",
  });

  const data = await getCommunicationsWorkspaceData(ctx);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Branded SMS &amp; WhatsApp Hub
        </h1>
        <p className="text-sm text-muted-foreground">
          {ctx.tenant.name} — Customize parent alert templates, send bulk
          announcements, queue fee defaulter &amp; birthday alerts, and dispatch
          against campus credits.
        </p>
      </div>

      <CommunicationsHub slug={ctx.tenant.slug} tenant={ctx.tenant} data={data} />
    </div>
  );
}

export default function AdminCommunicationsPage(props: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="h-96 animate-pulse rounded-xl border border-border bg-card" />
      }
    >
      <CommunicationsContent params={props.params} />
    </Suspense>
  );
}

