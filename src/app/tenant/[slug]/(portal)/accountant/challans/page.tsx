import { Suspense } from "react";
import { connection } from "next/server";
import { ChallansManager } from "@/components/fees/challans-manager";
import { requireTenantSession } from "@/lib/auth/dal";
import { getAccountantWorkspaceData } from "@/lib/fees/queries";

async function AccountantChallansContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;

  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["accountant", "school_admin"],
    nextPath: "/accountant/challans",
  });

  const data = await getAccountantWorkspaceData(ctx);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Monthly Fee Challans & Billing
        </h1>
        <p className="text-sm text-muted-foreground">
          Generate dual-copy barcoded fee challans for {ctx.tenant.name} with
          kinship concessions, scholarships, and carry-forward arrears.
        </p>
      </div>

      <ChallansManager slug={ctx.tenant.slug} tenant={ctx.tenant} data={data} />
    </div>
  );
}

export default function AccountantChallansPage(props: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="h-96 animate-pulse rounded-xl border border-border bg-card" />
      }
    >
      <AccountantChallansContent params={props.params} />
    </Suspense>
  );
}

