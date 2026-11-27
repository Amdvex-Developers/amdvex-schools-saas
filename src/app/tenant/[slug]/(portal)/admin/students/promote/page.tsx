import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { ArrowLeft } from "lucide-react";
import { BulkPromotionManager } from "@/components/admissions/bulk-promotion-manager";
import { Button } from "@/components/ui/button";
import { getStudentsAndKinshipData } from "@/lib/admissions/queries";
import { requireTenantSession } from "@/lib/auth/dal";
import { toTenantHref } from "@/lib/tenant/host";
import { getTenantBasePath } from "@/lib/tenant/server-routing";

async function BulkPromotionContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  const [ctx, basePath] = await Promise.all([
    requireTenantSession(slug, {
      allowedRoles: ["school_admin"],
      nextPath: "/admin/students/promote",
    }),
    getTenantBasePath(slug),
  ]);

  const data = await getStudentsAndKinshipData(ctx);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Bulk Class Promotion & Graduation
          </h1>
          <p className="text-sm text-muted-foreground">
            Promote whole sections to their next grade or graduate senior
            batches while automatically logging student lifecycle events.
          </p>
        </div>

        <Button asChild variant="outline" size="sm">
          <Link href={toTenantHref("/admin/students", basePath)}>
            <ArrowLeft className="h-4 w-4" />
            Back to Students
          </Link>
        </Button>
      </div>

      <BulkPromotionManager
        slug={ctx.tenant.slug}
        shiftsEnabled={ctx.tenant.shifts_enabled}
        data={data}
      />
    </div>
  );
}

export default function BulkPromotionPage(props: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="h-96 animate-pulse rounded-xl border border-border bg-card" />
      }
    >
      <BulkPromotionContent params={props.params} />
    </Suspense>
  );
}

