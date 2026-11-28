import { Suspense } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Barcode,
  Building2,
  CalendarCheck,
  CheckCircle2,
  GraduationCap,
  LockKeyhole,
  QrCode,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getAppDomainConfig } from "@/lib/env";
import { formatPKR } from "@/lib/pk-format";
import { getPublicSubscriptionPlans } from "@/lib/tenant/context";

const PLATFORM_FEATURES = [
  {
    icon: ShieldCheck,
    title: "Strict Multi-Tenant Isolation",
    description:
      "Every school runs in an isolated workspace with PostgreSQL Row-Level Security protecting students, challans, and staff.",
  },
  {
    icon: Users,
    title: "Kinship & Sibling Discounts",
    description:
      "Match siblings automatically by Father CNIC (`#####-#######-#`) or mobile number for unified household billing.",
  },
  {
    icon: Barcode,
    title: "Barcoded Challans & Cash POS",
    description:
      "Print A4 3-fold barcoded fee vouchers with arrears carry-forward and reconcile counter cash or JazzCash/EasyPaisa payments.",
  },
  {
    icon: CalendarCheck,
    title: "Morning & Evening Shifts",
    description:
      "Tap-only bulk attendance per class, section, and shift with automated parent Absent/Leave WhatsApp & SMS alerts.",
  },
  {
    icon: GraduationCap,
    title: "Exams & Narrative Result Cards",
    description:
      "Conflict-free timetables, date sheets, configurable BISE grading scales, class positions, and downloadable PDF report cards.",
  },
  {
    icon: QrCode,
    title: "QR-Verified Certificates",
    description:
      "Auto-generate School Leaving (SLC), Character, and Bonafide certificates with instant public QR verification.",
  },
];

async function PricingSection() {
  const plans = await getPublicSubscriptionPlans();

  return (
    <div className="grid gap-6 md:grid-cols-3">
      {plans.map((plan, index) => {
        const isPopular = plan.code === "growth" || index === 1;
        return (
          <Card
            key={plan.id}
            className={
              isPopular
                ? "relative border-primary ring-1 ring-primary/15"
                : ""
            }
          >
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle>{plan.name}</CardTitle>
                {isPopular ? <Badge>Most Popular</Badge> : null}
              </div>
              <CardDescription>{plan.description}</CardDescription>
              <div className="pt-3">
                <span className="font-mono text-3xl font-bold tracking-tight tabular-nums">
                  {formatPKR(plan.monthly_price_pkr)}
                </span>
                <span className="text-sm text-muted-foreground"> / month</span>
              </div>
            </CardHeader>
            <CardContent className="space-y-2.5 text-sm">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
                <span className="tabular-nums">
                  Up to {plan.max_students.toLocaleString("en-PK")} students
                </span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
                <span className="tabular-nums">
                  Up to {plan.max_staff} staff &amp; teachers
                </span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
                <span className="tabular-nums">
                  {plan.monthly_sms_quota.toLocaleString("en-PK")} Branded SMS / mo
                </span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
                <span className="tabular-nums">
                  {plan.monthly_whatsapp_quota.toLocaleString("en-PK")} WhatsApp alerts / mo
                </span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
                <span>
                  {plan.features?.jazzcash_easypaisa
                    ? "JazzCash & EasyPaisa Merchant Integration"
                    : "Counter Cash POS & Barcoded Challans"}
                </span>
              </div>
            </CardContent>
            <CardFooter>
              <Button asChild variant={isPopular ? "default" : "outline"} className="w-full">
                <Link href="/login">
                  <LockKeyhole className="h-3.5 w-3.5" />
                  Admin Provisioned Access
                </Link>
              </Button>
            </CardFooter>
          </Card>
        );
      })}
    </div>
  );
}

export default function LandingPage() {
  const { appName } = getAppDomainConfig();

  return (
    <div className="min-h-screen flex flex-col bg-background">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur-xs">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <span className="font-heading text-base font-bold tracking-tight">
                {appName}
              </span>
              <span className="hidden font-mono text-[11px] text-muted-foreground sm:block">
                Enterprise Multi-Tenant Campus OS
              </span>
            </div>
          </Link>

          <nav className="hidden items-center gap-6 text-sm font-medium text-muted-foreground md:flex">
            <a href="#features" className="hover:text-foreground">
              Capabilities
            </a>
            <a href="#pricing" className="hover:text-foreground">
              PKR Plans
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <Button asChild size="sm">
              <Link href="/login">
                Sign In
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="border-b border-border bg-card">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:py-20">
          <div className="grid gap-10 lg:grid-cols-12 lg:items-center">
            <div className="space-y-6 lg:col-span-7">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="success">Invite-Only Platform</Badge>
                <Badge variant="outline" className="font-mono">
                  PKR • CNIC • BISE • WhatsApp
                </Badge>
              </div>
              <h1 className="font-heading text-3xl font-bold tracking-tight text-foreground sm:text-5xl">
                Enterprise Operating System for Modern Schools.
              </h1>
              <p className="max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
                Provisioned multi-tenant workspaces with barcoded fee challans,
                JazzCash &amp; EasyPaisa reconciliation, kinship sibling
                discounts, shift attendance, and isolated campus portals.
              </p>

              <div className="flex flex-wrap gap-3">
                <Button asChild size="lg">
                  <Link href="/login">
                    Sign In to Your Workspace
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </div>
            </div>

            <div className="lg:col-span-5">
              <Card className="bg-background">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <LockKeyhole className="h-4 w-4 text-primary" />
                    Unified Single Sign-On Access
                  </CardTitle>
                  <CardDescription>
                    One central entry point routes each provisioned user to
                    their exact workspace.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-xs text-muted-foreground">
                  <div className="flex items-center justify-between rounded-lg border border-border bg-card px-3 py-2.5">
                    <span className="font-medium text-foreground">
                      Platform Governance
                    </span>
                    <span className="font-mono text-primary">/super-admin</span>
                  </div>
                  <div className="flex items-center justify-between rounded-lg border border-border bg-card px-3 py-2.5">
                    <span className="font-medium text-foreground">
                      Partner Lead Desk
                    </span>
                    <span className="font-mono text-primary">/broker</span>
                  </div>
                  <div className="flex items-center justify-between rounded-lg border border-border bg-card px-3 py-2.5">
                    <span className="font-medium text-foreground">
                      Campus Admin, POS, Faculty &amp; Parent
                    </span>
                    <span className="font-mono text-primary">
                      /tenant/[slug]/dashboard
                    </span>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </section>

      {/* Modules */}
      <section id="features" className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
        <div className="mb-10 max-w-2xl space-y-2">
          <h2 className="font-heading text-2xl font-bold tracking-tight sm:text-3xl">
            Every Campus Workflow, Strictly Isolated per Tenant
          </h2>
          <p className="text-muted-foreground">
            Architected on PostgreSQL Row-Level Security, Cloudflare R2 document
            storage, and role-scoped Next.js App Router dashboards.
          </p>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {PLATFORM_FEATURES.map((feature) => {
            const Icon = feature.icon;
            return (
              <Card key={feature.title}>
                <CardHeader className="pb-3">
                  <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-200 bg-accent text-accent-foreground">
                    <Icon className="h-4 w-4" />
                  </div>
                  <CardTitle className="text-base">{feature.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {feature.description}
                  </p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="border-t border-border bg-card py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 space-y-8">
          <div className="max-w-2xl space-y-2">
            <h2 className="font-heading text-2xl font-bold tracking-tight sm:text-3xl">
              Institutional Subscription Plans in PKR
            </h2>
            <p className="text-muted-foreground">
              Transparent per-campus capacity with student caps, Branded
              SMS/WhatsApp quotas, and managed onboarding.
            </p>
          </div>

          <Suspense
            fallback={
              <div className="grid gap-6 md:grid-cols-3">
                {[1, 2, 3].map((i) => (
                  <Card key={i} className="h-80 animate-pulse bg-secondary/40" />
                ))}
              </div>
            }
          >
            <PricingSection />
          </Suspense>
        </div>
      </section>

      <footer className="mt-auto border-t border-border bg-background py-6">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-4 text-xs text-muted-foreground sm:flex-row sm:px-6">
          <p>© 2026 {appName}. Built for Pakistani &amp; Global Schools.</p>
          <div className="flex items-center gap-4">
            <Link href="/login" className="hover:text-foreground font-medium">
              Workspace Sign In
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
