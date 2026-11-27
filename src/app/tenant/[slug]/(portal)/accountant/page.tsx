import { Suspense } from "react";
import { connection } from "next/server";
import { CounterPosManager } from "@/components/fees/counter-pos-manager";
import { requireTenantSession } from "@/lib/auth/dal";
import { getAccountantWorkspaceData } from "@/lib/fees/queries";

async function AccountantContent({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ scan?: string }>;
}) {
  await connection();
  const [{ slug }, { scan }] = await Promise.all([params, searchParams]);

  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["accountant", "school_admin"],
    nextPath: "/accountant",
  });

  const data = await getAccountantWorkspaceData(ctx);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Fee Accountant & Counter Cash POS
        </h1>
        <p className="text-sm text-muted-foreground">
          {ctx.tenant.name} — Scan Code 128 fee challans, collect partial or
          full cash payments, print receipts, and reconcile online proofs.
        </p>
      </div>

      <CounterPosManager
        slug={ctx.tenant.slug}
        tenant={ctx.tenant}
        data={data}
        initialScan={scan ?? ""}
      />
    </div>
  );
}

export default function AccountantDashboardPage(props: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ scan?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="h-96 animate-pulse rounded-xl border border-border bg-card" />
      }
    >
      <AccountantContent
        params={props.params}
        searchParams={props.searchParams}
      />
    </Suspense>
  );
}
