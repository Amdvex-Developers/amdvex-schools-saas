import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { ArrowLeft } from "lucide-react";
import { SchoolOnboardingForm } from "@/components/onboarding/school-onboarding-form";
import { Button } from "@/components/ui/button";
import { getAppDomainConfig, hasServiceRoleEnv } from "@/lib/env";
import { getPublicSubscriptionPlans } from "@/lib/tenant/context";

async function OnboardingContent({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string }>;
}) {
  await connection();
  const [{ plan: selectedPlanCode }, plans] = await Promise.all([
    searchParams,
    getPublicSubscriptionPlans(),
  ]);
  const { rootDomain, protocol } = getAppDomainConfig();
  const initialPlan =
    plans.find((p) => p.code === selectedPlanCode) ?? plans[1] ?? plans[0];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex items-center justify-between">
        <Button asChild variant="ghost" size="sm">
          <Link href="/">
            <ArrowLeft className="h-4 w-4" />
            Back to Plans
          </Link>
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link href="/login">Platform Super Admin</Link>
        </Button>
      </div>

      <SchoolOnboardingForm
        plans={plans}
        initialPlanId={initialPlan?.id ?? ""}
        rootDomain={rootDomain}
        protocol={protocol}
        serviceRoleConfigured={hasServiceRoleEnv()}
      />
    </div>
  );
}

export default function OnboardingPage(props: PageProps<"/onboarding">) {
  return (
    <main className="min-h-screen p-4 py-8 sm:p-8">
      <Suspense
        fallback={
          <div className="mx-auto max-w-6xl h-96 animate-pulse rounded-xl bg-card border border-border" />
        }
      >
        <OnboardingContent searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
