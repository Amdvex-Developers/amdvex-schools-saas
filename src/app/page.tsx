import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import {
  ArrowRight,
  Barcode,
  Building2,
  CalendarCheck,
  CheckCircle2,
  GraduationCap,
  MessageSquare,
  QrCode,
  ShieldCheck,
  Users,
} from "lucide-react";
import { SubdomainLauncher } from "@/components/landing/subdomain-launcher";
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
import { getAppDomainConfig, hasSupabaseEnv } from "@/lib/env";
import { formatPKR } from "@/lib/pk-format";
import { getPublicSubscriptionPlans } from "@/lib/tenant/context";

const PLATFORM_FEATURES = [
  {
    icon: ShieldCheck,
    title: "Strict Multi-Tenant Isolation",
    description:
      "Every school runs on its own subdomain with PostgreSQL Row-Level Security isolating students, challans, and staff.",
  },
  {
    icon: Users,
    title: "Kinship & Sibling Discounts",
    description:
      "Match siblings automatically by Father CNIC (`#####-#######-#`) or phone for unified family billing and automatic concessions.",
  },
  {
    icon: Barcode,
    title: "Barcoded Challans & Cash POS",
    description:
      "Print A4 3-fold barcoded fee vouchers with arrears carry-forward and collect fast counter cash or JazzCash/EasyPaisa payments.",
  },
  {
    icon: CalendarCheck,
    title: "Morning & Evening Shifts",
    description:
      "Tap-only bulk attendance per class, section, and shift with automated parent Absent/Leave alerts.",
  },
  {
    icon: GraduationCap,
    title: "Exams & Narrative Result Cards",
    description:
      "Conflict-free timetables, date sheets, configurable grading scales, class positions, and downloadable result cards.",
  },
  {
    icon: QrCode,
    title: "QR-Verified Certificates",
    description:
      "Auto-generate School Leaving (SLC), Character, and Bonafide certificates with instant public QR authenticity verification.",
  },
];

async function PricingSection() {
  await connection();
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
                ? "relative border-primary shadow-md ring-1 ring-primary/20"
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
                <span className="text-3xl font-bold tracking-tight tabular-nums">
                  {formatPKR(plan.monthly_price_pkr)}
                </span>
                <span className="text-sm text-muted-foreground"> / month</span>
              </div>
            </CardHeader>
            <CardContent className="space-y-2.5 text-sm">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
                <span>Up to {plan.max_students.toLocaleString("en-PK")} students</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
                <span>Up to {plan.max_staff} staff & teachers</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
                <span>
                  {plan.monthly_sms_quota.toLocaleString("en-PK")} Branded SMS / mo
                </span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
                <span>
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
              <Button
                asChild
                variant={isPopular ? "default" : "outline"}
                className="w-full"
              >
                <Link href={`/onboarding?plan=${plan.code}`}>
                  Start 14-Day Trial
                  <ArrowRight className="h-4 w-4" />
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
  const { appName, rootDomain, protocol } = getAppDomainConfig();
  const supabaseConfigured = hasSupabaseEnv();

  return (
    <div className="min-h-screen flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-border bg-card/90 backdrop-blur-xs">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <span className="text-base font-bold tracking-tight">{appName}</span>
              <span className="hidden text-xs text-muted-foreground sm:block">
                Multi-Tenant Campus OS
              </span>
            </div>
          </Link>

          <nav className="hidden items-center gap-6 text-sm font-medium text-muted-foreground md:flex">
            <a href="#features" className="hover:text-foreground">
              Modules
            </a>
            <a href="#pricing" className="hover:text-foreground">
              PKR Plans
            </a>
            <a href="#portal-finder" className="hover:text-foreground">
              School Portal
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <Button asChild variant="ghost" size="sm">
              <Link href="/super-admin">Super Admin</Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/onboarding">Onboard School</Link>
            </Button>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="border-b border-border bg-gradient-to-b from-emerald-50/70 via-background to-background">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:py-20">
          <div className="grid gap-10 lg:grid-cols-12 lg:items-center">
            <div className="space-y-6 lg:col-span-7">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="success">Built for Pakistani Schools</Badge>
                <Badge variant="outline">PKR • CNIC • Morning/Evening</Badge>
              </div>
              <h1 className="text-3xl font-bold tracking-tight text-foreground sm:text-5xl">
                One Multi-Tenant Operating System for Modern Schools.
              </h1>
              <p className="max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
                Give every campus its own isolated portal (
                <code className="rounded bg-secondary px-1.5 py-0.5 font-mono text-sm text-foreground">
                  schoolname.{rootDomain}
                </code>
                ), barcoded fee challans, JazzCash &amp; EasyPaisa online collection,
                kinship sibling discounts, shift attendance, and parent self-service.
              </p>

              <div className="flex flex-wrap gap-3">
                <Button asChild size="lg">
                  <Link href="/onboarding">
                    Launch Your School Campus
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
                <Button asChild variant="outline" size="lg">
                  <Link href="/login">Platform Super Admin Login</Link>
                </Button>
              </div>

              {!supabaseConfigured ? (
                <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 inline-block">
                  Preview mode: connect Supabase credentials in <code>.env.local</code>{" "}
                  and apply <code>supabase/migrations</code> to activate live auth & data.
                </p>
              ) : null}
            </div>

            <div className="lg:col-span-5" id="portal-finder">
              <Card className="shadow-sm">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <MessageSquare className="h-4 w-4 text-primary" />
                    Sign In to Your School Subdomain
                  </CardTitle>
                  <CardDescription>
                    Principals, accountants, teachers, and parents sign in directly on
                    their campus subdomain.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <SubdomainLauncher rootDomain={rootDomain} protocol={protocol} />
                  <div className="rounded-lg bg-secondary/70 p-3 text-xs text-muted-foreground space-y-1">
                    <p className="font-medium text-foreground">Supported School Roles</p>
                    <p>
                      Principal / Admin • Fee Accountant • Faculty / Teacher • Parent Portal
                    </p>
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
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Every Campus Workflow, Strictly Isolated per Tenant
          </h2>
          <p className="text-muted-foreground">
            Architected on PostgreSQL Row-Level Security, Cloudflare R2 document storage,
            and role-scoped Next.js App Router dashboards.
          </p>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {PLATFORM_FEATURES.map((feature) => {
            const Icon = feature.icon;
            return (
              <Card key={feature.title}>
                <CardHeader className="pb-3">
                  <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                    <Icon className="h-5 w-5" />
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
      <section
        id="pricing"
        className="border-t border-border bg-secondary/40 py-14"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 space-y-8">
          <div className="max-w-2xl space-y-2">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
              Simple Monthly Subscription Plans in PKR
            </h2>
            <p className="text-muted-foreground">
              Transparent per-campus pricing with student caps, Branded SMS/WhatsApp
              quotas, and instant plan enforcement.
            </p>
          </div>

          <Suspense
            fallback={
              <div className="grid gap-6 md:grid-cols-3">
                {[1, 2, 3].map((i) => (
                  <Card key={i} className="h-80 animate-pulse bg-card/60" />
                ))}
              </div>
            }
          >
            <PricingSection />
          </Suspense>
        </div>
      </section>

      <footer className="mt-auto border-t border-border bg-card py-6">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-4 text-xs text-muted-foreground sm:flex-row sm:px-6">
          <p>© 2026 {appName}. Built for Pakistani & Global Schools.</p>
          <div className="flex items-center gap-4">
            <Link href="/login" className="hover:text-foreground">
              Super Admin Login
            </Link>
            <Link href="/onboarding" className="hover:text-foreground">
              Onboard School
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
