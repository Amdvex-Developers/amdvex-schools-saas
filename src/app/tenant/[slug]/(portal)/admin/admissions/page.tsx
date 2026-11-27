import { Suspense } from "react";
import { connection } from "next/server";
import { AdmissionsManager } from "@/components/admissions/admissions-manager";
import { getAdmissionsPageData } from "@/lib/admissions/queries";
import { requireTenantSession } from "@/lib/auth/dal";

async function AdmissionsContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/admissions",
  });

  const data = await getAdmissionsPageData(ctx);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Admissions & Entry Tests
        </h1>
        <p className="text-sm text-muted-foreground">
          Manage walk-in admission inquiries, entry test results, and one-click
          enrollment with CNIC sibling detection for {ctx.tenant.name}.
        </p>
      </div>

      <AdmissionsManager
        slug={ctx.tenant.slug}
        schoolCity={ctx.tenant.city}
        shiftsEnabled={ctx.tenant.shifts_enabled}
        data={data}
      />
    </div>
  );
}

export default function AdmissionsPage(props: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="h-96 animate-pulse rounded-xl border border-border bg-card" />
      }
    >
      <AdmissionsContent params={props.params} />
    </Suspense>
  );
}

