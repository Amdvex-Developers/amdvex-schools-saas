import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { AlertTriangle, CreditCard, LogOut } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { signOutAction } from "@/lib/auth/actions";
import { requireTenantSession } from "@/lib/auth/dal";
import { toTenantHref } from "@/lib/tenant/host";
import { getTenantBasePath } from "@/lib/tenant/server-routing";

async function SubscriptionLockedContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  const [ctx, basePath] = await Promise.all([
    requireTenantSession(slug, { allowWhenLocked: true }),
    getTenantBasePath(slug),
  ]);
  const loginHref = toTenantHref("/login", basePath);

  return (
    <Card className="max-w-lg w-full border-amber-300 shadow-sm">
      <CardHeader className="space-y-3">
        <div className="flex items-center justify-between">
          <Badge variant="destructive" className="uppercase">
            {ctx.subscription.reason.replace("_", " ")}
          </Badge>
          <span className="font-mono text-xs text-muted-foreground">
            {ctx.tenant.slug}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <div>
            <CardTitle>{ctx.subscription.noticeTitle}</CardTitle>
            <CardDescription>{ctx.tenant.name}</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm leading-relaxed text-muted-foreground">
          {ctx.subscription.noticeMessage}
        </p>

        <div className="rounded-xl border border-border bg-secondary/50 p-4 text-xs space-y-1.5">
          <p className="flex items-center gap-1.5 font-semibold text-foreground">
            <CreditCard className="h-4 w-4 text-primary" />
            Subscription Renewal Instructions
          </p>
          <p className="text-muted-foreground">
            School operations (admissions, fee vouchers, POS, attendance, and parent
            portal) are locked automatically until the Super Admin renews or reactivates
            this workspace.
          </p>
          <p className="text-muted-foreground">
            Plan End Date:{" "}
            <span className="font-medium text-foreground">
              {new Date(ctx.tenant.subscription_ends_at).toLocaleDateString("en-PK", {
                dateStyle: "medium",
              })}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <form action={signOutAction.bind(null, loginHref)}>
            <Button type="submit" variant="outline">
              <LogOut className="h-4 w-4" />
              Sign Out
            </Button>
          </form>
          {!ctx.subscription.isLocked ? (
            <Button asChild>
              <Link href={toTenantHref("/dashboard", basePath)}>Return to Workspace</Link>
            </Button>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}

export default function SubscriptionLockedPage(props: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Suspense
        fallback={
          <Card className="h-72 w-full max-w-lg animate-pulse bg-card" />
        }
      >
        <SubscriptionLockedContent params={props.params} />
      </Suspense>
    </main>
  );
}

