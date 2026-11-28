import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import {
  Building2,
  CheckCircle2,
  LockKeyhole,
  ShieldCheck,
  Users,
} from "lucide-react";
import { LoginForm } from "@/components/auth/login-form";
import { signInUnifiedAction } from "@/lib/auth/actions";
import { getSessionUser, resolveAuthenticatedHomeDestination } from "@/lib/auth/dal";

const PLATFORM_HIGHLIGHTS = [
  {
    icon: ShieldCheck,
    title: "Strict Multi-Tenant PostgreSQL RLS",
    detail: "Campus students, challans, and staff records remain strictly isolated per institution.",
  },
  {
    icon: Users,
    title: "Unified Role-Aware Routing",
    detail: "Super Admin, Partner Brokers, Principals, Accountants, Teachers, and Parents sign in from one workspace.",
  },
  {
    icon: LockKeyhole,
    title: "Invite-Only Provisioned Access",
    detail: "Zero public sign-ups. Every campus, staff, and broker account is vetted and provisioned internally.",
  },
];

async function LoginContent({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  await connection();
  const params = await searchParams;
  const nextPath =
    params.next && params.next.startsWith("/") && !params.next.startsWith("//")
      ? params.next
      : undefined;

  const existingUser = await getSessionUser();
  if (existingUser) {
    const resolved = await resolveAuthenticatedHomeDestination(
      existingUser.id,
      nextPath ?? null
    );
    if (resolved.destination) {
      redirect(resolved.destination);
    }
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-background">
      {/* Left: Clean Enterprise Sign-In Panel */}
      <div className="flex flex-col justify-between p-6 sm:p-10 lg:col-span-6 xl:col-span-5 bg-card lg:border-r border-border">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Building2 className="h-5 w-5" />
          </div>
          <div>
            <p className="font-heading text-sm font-bold tracking-tight text-foreground">
              Amdvex School SaaS
            </p>
            <p className="font-mono text-[11px] text-muted-foreground">
              Campus &amp; Governance OS
            </p>
          </div>
        </div>

        <div className="mx-auto w-full max-w-[400px] py-10 space-y-6">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-accent px-2.5 py-0.5 font-mono text-[11px] font-medium text-accent-foreground">
              <LockKeyhole className="h-3 w-3" />
              Invite-Only Unified Sign-In
            </span>
            <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Sign in to your workspace
            </h1>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Enter the credentials issued by your Platform or School
              Administrator. You will be routed to your assigned portal
              automatically.
            </p>
          </div>

          <LoginForm
            action={signInUnifiedAction}
            nextPath={nextPath}
            submitLabel="Continue to Workspace"
          />

          <div className="rounded-lg border border-border bg-background p-3.5 text-xs text-muted-foreground space-y-1">
            <p className="font-medium text-foreground">Need workspace credentials?</p>
            <p>
              Public self-registration is disabled. Contact Amdvex Platform
              Administration or your campus Principal for account provisioning.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>© 2026 Amdvex Developers</span>
          <span className="font-mono">TLS • RLS Isolated</span>
        </div>
      </div>

      {/* Right: Architectural Security & Platform Overview */}
      <div className="hidden lg:flex lg:col-span-6 xl:col-span-7 flex-col justify-between bg-[#0f172a] p-12 text-slate-100 relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              "radial-gradient(#0d9488 1px, transparent 1px)",
            backgroundSize: "24px 24px",
          }}
        />

        <div className="relative z-10 flex items-center justify-between">
          <span className="rounded-md border border-slate-700 bg-slate-900/90 px-3 py-1 font-mono text-xs text-emerald-300">
            AMDVEX • ENTERPRISE MULTI-TENANT CORE
          </span>
          <span className="font-mono text-xs text-slate-400">
            PKR • CNIC • BISE READY
          </span>
        </div>

        <div className="relative z-10 max-w-xl space-y-8">
          <div className="space-y-3">
            <h2 className="font-heading text-3xl font-bold tracking-tight text-white leading-tight">
              One disciplined control plane for modern school networks.
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Unifying campus administration, barcoded fee collection,
              kinship concessions, shift attendance, automated WhatsApp alerts,
              and partner onboarding workflows under strict database security.
            </p>
          </div>

          <div className="grid gap-3.5">
            {PLATFORM_HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="flex items-start gap-3.5 rounded-xl border border-slate-800 bg-slate-900/75 p-4"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-950/60 text-emerald-400">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-white">
                      {item.title}
                    </p>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      {item.detail}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="relative z-10 flex flex-wrap items-center gap-4 border-t border-slate-800 pt-6 text-xs text-slate-400">
          <span className="flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
            Super Admin Governance
          </span>
          <span className="flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
            Restricted Partner Broker Desk
          </span>
          <span className="flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
            Campus Admin, POS, Faculty &amp; Parent Portals
          </span>
        </div>
      </div>
    </div>
  );
}

export default function UnifiedLoginPage(props: PageProps<"/login">) {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center p-6">
          <div className="h-96 w-full max-w-md animate-pulse rounded-xl border border-border bg-card" />
        </main>
      }
    >
      <LoginContent searchParams={props.searchParams} />
    </Suspense>
  );
}
