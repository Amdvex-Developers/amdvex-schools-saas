import { Suspense } from "react";
import { connection } from "next/server";
import { StudentsKinshipManager } from "@/components/admissions/students-kinship-manager";
import { getStudentsAndKinshipData } from "@/lib/admissions/queries";
import { requireTenantSession } from "@/lib/auth/dal";

async function StudentsDirectoryContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/students",
  });

  const data = await getStudentsAndKinshipData(ctx);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Students & Household Kinship
        </h1>
        <p className="text-sm text-muted-foreground">
          Browse enrolled students, link siblings by Father CNIC, manage sibling
          discounts, and launch bulk class promotions for {ctx.tenant.name}.
        </p>
      </div>

      <StudentsKinshipManager
        slug={ctx.tenant.slug}
        schoolCity={ctx.tenant.city}
        shiftsEnabled={ctx.tenant.shifts_enabled}
        data={data}
      />
    </div>
  );
}

export default function StudentsDirectoryPage(props: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="h-96 animate-pulse rounded-xl border border-border bg-card" />
      }
    >
      <StudentsDirectoryContent params={props.params} />
    </Suspense>
  );
}

