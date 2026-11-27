import { Suspense } from "react";
import { connection } from "next/server";
import { ExamsWorkspace } from "@/components/academics-ops/exams-workspace";
import { getTeacherWorkspaceData } from "@/lib/academics-ops/queries";
import { requireTenantSession } from "@/lib/auth/dal";

async function TeacherExamsContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["teacher", "school_admin"],
    nextPath: "/teacher/exams",
  });

  const data = await getTeacherWorkspaceData(ctx);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Exams, Marks Entry & Result Cards
        </h1>
        <p className="text-sm text-muted-foreground">
          {ctx.tenant.name} — Enter subject marks, compute Pakistani BISE grades
          & positions, export bulk result PDFs, and publish to Parent Portal.
        </p>
      </div>

      <ExamsWorkspace
        slug={ctx.tenant.slug}
        role={ctx.membership.role}
        tenant={ctx.tenant}
        shiftsEnabled={ctx.tenant.shifts_enabled}
        data={data}
      />
    </div>
  );
}

export default function TeacherExamsPage(props: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="h-96 animate-pulse rounded-xl border border-border bg-card" />
      }
    >
      <TeacherExamsContent params={props.params} />
    </Suspense>
  );
}

