import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { requireTenantSession } from "@/lib/auth/dal";
import { toTenantHref } from "@/lib/tenant/host";
import { getTenantBasePath } from "@/lib/tenant/server-routing";
import { getRoleHomePath } from "@/lib/tenant/subscription";

async function DashboardRedirectContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  const [ctx, basePath] = await Promise.all([
    requireTenantSession(slug, { nextPath: "/dashboard" }),
    getTenantBasePath(slug),
  ]);
  redirect(toTenantHref(getRoleHomePath(ctx.membership.role), basePath));
  return null;
}

export default function TenantDashboardRedirectPage(props: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="h-40 animate-pulse rounded-xl bg-card border border-border" />
      }
    >
      <DashboardRedirectContent params={props.params} />
    </Suspense>
  );
}
