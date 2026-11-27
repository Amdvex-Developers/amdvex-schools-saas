import { Suspense } from "react";
import { connection } from "next/server";
import { StaffManager } from "@/components/school-admin/staff-manager";
import { requireTenantSession } from "@/lib/auth/dal";
import { getSchoolStaffData } from "@/lib/school-admin/queries";

async function SchoolStaffContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/staff",
  });

  const data = await getSchoolStaffData(ctx);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Staff & Role Management
        </h1>
        <p className="text-sm text-muted-foreground">
          Create and manage Teacher, Fee Accountant, and Principal login
          accounts for {ctx.tenant.name}.
        </p>
      </div>

      <StaffManager
        slug={ctx.tenant.slug}
        currentUserId={ctx.userId}
        data={data}
      />
    </div>
  );
}

export default function SchoolStaffPage(props: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="h-80 animate-pulse rounded-xl bg-card border border-border" />
      }
    >
      <SchoolStaffContent params={props.params} />
    </Suspense>
  );
}

