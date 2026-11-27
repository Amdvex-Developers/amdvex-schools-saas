import { Suspense } from "react";
import { connection } from "next/server";
import { ParentFeesPortal } from "@/components/fees/parent-fees-portal";
import { getParentAcademicsData } from "@/lib/academics-ops/queries";
import { requireTenantSession } from "@/lib/auth/dal";
import { getParentFeesData } from "@/lib/fees/queries";

async function ParentContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["parent"],
    nextPath: "/parent",
  });

  const [data, academics] = await Promise.all([
    getParentFeesData(ctx),
    getParentAcademicsData(ctx),
  ]);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Parent Web Portal</h1>
        <p className="text-sm text-muted-foreground">
          {ctx.tenant.name} — Family-isolated sibling view, barcoded fee
          challans, online JazzCash/EasyPaisa payments, attendance, timetables,
          and published result cards.
        </p>
      </div>

      <ParentFeesPortal
        slug={ctx.tenant.slug}
        tenant={ctx.tenant}
        data={data}
        academics={academics}
      />
    </div>
  );
}

export default function ParentPortalPage(props: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="h-96 animate-pulse rounded-xl border border-border bg-card" />
      }
    >
      <ParentContent params={props.params} />
    </Suspense>
  );
}
