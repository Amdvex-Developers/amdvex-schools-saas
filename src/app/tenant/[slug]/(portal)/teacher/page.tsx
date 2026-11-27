import { Suspense } from "react";
import { connection } from "next/server";
import { AttendanceWorkspace } from "@/components/academics-ops/attendance-workspace";
import { getTeacherWorkspaceData } from "@/lib/academics-ops/queries";
import { requireTenantSession } from "@/lib/auth/dal";

async function TeacherContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["teacher", "school_admin"],
    nextPath: "/teacher",
  });

  const data = await getTeacherWorkspaceData(ctx);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Faculty Attendance & Class Hub
        </h1>
        <p className="text-sm text-muted-foreground">
          {ctx.tenant.name} — Fast tap-to-mark Morning/Evening attendance,
          instant parent absent alerts, weekly timetable, and examination result
          cards.
        </p>
      </div>

      <AttendanceWorkspace
        slug={ctx.tenant.slug}
        shiftsEnabled={ctx.tenant.shifts_enabled}
        data={data}
      />
    </div>
  );
}

export default function TeacherDashboardPage(props: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="h-96 animate-pulse rounded-xl border border-border bg-card" />
      }
    >
      <TeacherContent params={props.params} />
    </Suspense>
  );
}
