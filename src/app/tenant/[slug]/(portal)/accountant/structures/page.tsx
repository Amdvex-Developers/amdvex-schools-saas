import { Suspense } from "react";
import { connection } from "next/server";
import { FeeStructuresManager } from "@/components/fees/fee-structures-manager";
import { requireTenantSession } from "@/lib/auth/dal";
import { getAccountantWorkspaceData } from "@/lib/fees/queries";

async function AccountantStructuresContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;

  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["accountant", "school_admin"],
    nextPath: "/accountant/structures",
  });

  const data = await getAccountantWorkspaceData(ctx);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Fee Setup, Scholarships & Gateways
        </h1>
        <p className="text-sm text-muted-foreground">
          Define Pakistani fee heads, class-wise monthly/annual schedules,
          student concessions, and JazzCash / EasyPaisa credentials for{" "}
          {ctx.tenant.name}.
        </p>
      </div>

      <FeeStructuresManager
        slug={ctx.tenant.slug}
        role={ctx.membership.role}
        data={data}
      />
    </div>
  );
}

export default function AccountantStructuresPage(props: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="h-96 animate-pulse rounded-xl border border-border bg-card" />
      }
    >
      <AccountantStructuresContent params={props.params} />
    </Suspense>
  );
}

