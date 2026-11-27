import { Suspense } from "react";
import { connection } from "next/server";
import { ReportsAuditHub } from "@/components/comms/reports-audit-hub";
import { requireTenantSession } from "@/lib/auth/dal";
import { getReportsAndAuditData } from "@/lib/comms/queries";

async function ReportsContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;

  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/reports",
  });

  const data = await getReportsAndAuditData(ctx);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Operational Reports &amp; Security Audit Trail
        </h1>
        <p className="text-sm text-muted-foreground">
          {ctx.tenant.name} — Executive enrollment, collection, attendance and
          exam analytics, formula-safe CSV exports, and immutable audit logs.
        </p>
      </div>

      <ReportsAuditHub slug={ctx.tenant.slug} tenant={ctx.tenant} data={data} />
    </div>
  );
}

export default function AdminReportsPage(props: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="h-96 animate-pulse rounded-xl border border-border bg-card" />
      }
    >
      <ReportsContent params={props.params} />
    </Suspense>
  );
}

