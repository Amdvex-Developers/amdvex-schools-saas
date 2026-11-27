import { Suspense } from "react";
import { connection } from "next/server";
import { TimetableWorkspace } from "@/components/academics-ops/timetable-workspace";
import { getTeacherWorkspaceData } from "@/lib/academics-ops/queries";
import { requireTenantSession } from "@/lib/auth/dal";

async function TeacherTimetableContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["teacher", "school_admin"],
    nextPath: "/teacher/timetable",
  });

  const data = await getTeacherWorkspaceData(ctx);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Class & Teacher Timetable
        </h1>
        <p className="text-sm text-muted-foreground">
          {ctx.tenant.name} — Shift-wise Monday–Saturday schedule with automatic
          teacher clash detection.
        </p>
      </div>

      <TimetableWorkspace
        slug={ctx.tenant.slug}
        role={ctx.membership.role}
        currentUserId={ctx.userId}
        shiftsEnabled={ctx.tenant.shifts_enabled}
        data={data}
      />
    </div>
  );
}

export default function TeacherTimetablePage(props: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="h-96 animate-pulse rounded-xl border border-border bg-card" />
      }
    >
      <TeacherTimetableContent params={props.params} />
    </Suspense>
  );
}

