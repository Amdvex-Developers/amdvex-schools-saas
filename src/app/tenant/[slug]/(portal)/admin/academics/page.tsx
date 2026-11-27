import { Suspense } from "react";
import { connection } from "next/server";
import { AcademicsManager } from "@/components/school-admin/academics-manager";
import { requireTenantSession } from "@/lib/auth/dal";
import { getSchoolAcademicsData } from "@/lib/school-admin/queries";

async function SchoolAcademicsContent({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  await connection();
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/academics",
  });

  const data = await getSchoolAcademicsData(ctx);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Academic Setup</h1>
        <p className="text-sm text-muted-foreground">
          Configure classes, Morning & Evening sections, subjects, teacher
          assignments, and academic years for {ctx.tenant.name}.
        </p>
      </div>

      <AcademicsManager
        slug={ctx.tenant.slug}
        shiftsEnabled={ctx.tenant.shifts_enabled}
        initialTab={query.tab}
        data={data}
      />
    </div>
  );
}

export default function SchoolAcademicsPage(props: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="h-80 animate-pulse rounded-xl bg-card border border-border" />
      }
    >
      <SchoolAcademicsContent
        params={props.params}
        searchParams={props.searchParams}
      />
    </Suspense>
  );
}

