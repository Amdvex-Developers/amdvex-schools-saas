import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import {
  ArrowRight,
  Banknote,
  BookOpen,
  CheckCircle2,
  CircleDot,
  GraduationCap,
  MessageSquare,
  Settings,
  ShieldCheck,
  UserCog,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { requireTenantSession } from "@/lib/auth/dal";
import { formatPKR, SHIFT_LABELS } from "@/lib/pk-format";
import { getSchoolAdminDashboardData } from "@/lib/school-admin/queries";
import { toTenantHref } from "@/lib/tenant/host";
import { getTenantBasePath } from "@/lib/tenant/server-routing";
import { ROLE_DISPLAY_NAMES } from "@/lib/tenant/subscription";

async function SchoolAdminContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  const [ctx, basePath] = await Promise.all([
    requireTenantSession(slug, {
      allowedRoles: ["school_admin"],
      nextPath: "/admin",
    }),
    getTenantBasePath(slug),
  ]);
  const href = (subPath: string) => toTenantHref(subPath, basePath);

  const data = await getSchoolAdminDashboardData(ctx);
  const completedSteps = data.setupChecklist.filter((s) => s.completed).length;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Principal Executive Dashboard
          </h1>
          <p className="text-sm text-muted-foreground">
            {ctx.tenant.name} • {ctx.tenant.city}, {ctx.tenant.province}
            {ctx.tenant.emis_code ? ` • EMIS: ${ctx.tenant.emis_code}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {ctx.tenant.shifts_enabled.map((shift) => (
            <Badge key={shift} variant="outline">
              {SHIFT_LABELS[shift]}
            </Badge>
          ))}
          {data.plan ? (
            <Badge variant="secondary">
              {data.plan.name} ({formatPKR(data.plan.monthly_price_pkr)}/mo)
            </Badge>
          ) : null}
        </div>
      </div>

      {/* Live Campus KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2">
              <Users className="h-4 w-4 text-primary" />
              Active Students & Families
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {data.counts.activeStudents}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {data.counts.families} families • {data.counts.pendingInquiries} open
            inquiries
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-primary" />
              Academic Structure
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {data.counts.classes} Classes
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {data.counts.sections} shift sections • {data.counts.subjects}{" "}
            subjects
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2">
              <UserCog className="h-4 w-4 text-primary" />
              Campus Team
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {data.counts.activeStaff}
              {data.plan ? (
                <span className="text-sm font-normal text-muted-foreground">
                  {" "}
                  / {data.plan.max_staff}
                </span>
              ) : null}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Principals, teachers & fee accountants
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary" />
              SMS & WhatsApp Credits
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {ctx.tenant.sms_credits_balance} /{" "}
              {ctx.tenant.whatsapp_credits_balance}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {ctx.subscription.daysRemaining} days remaining in billing cycle
          </CardContent>
        </Card>
      </div>

      {/* Campus Foundation Setup & Quick Actions */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle className="text-lg">
                  Campus Launch Checklist
                </CardTitle>
                <CardDescription>
                  Configure your school profile, academic classes/subjects, and
                  staff logins before running daily admissions and fee billing.
                </CardDescription>
              </div>
              <Badge
                variant={
                  completedSteps === data.setupChecklist.length
                    ? "success"
                    : "warning"
                }
              >
                {completedSteps}/{data.setupChecklist.length} Ready
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.setupChecklist.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-3 rounded-xl border border-border bg-secondary/30 p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-3">
                  {item.completed ? (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                  ) : (
                    <CircleDot className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                  )}
                  <div>
                    <p className="text-sm font-semibold">{item.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {item.description}
                    </p>
                  </div>
                </div>
                <Button asChild size="sm" variant="outline" className="shrink-0">
                  <Link href={href(item.href)}>
                    {item.actionLabel}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Active Campus Staff</CardTitle>
            <CardDescription>
              Accounts with subdomain sign-in access.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.staffPreview.map((member) => (
              <div
                key={member.membershipId}
                className="flex items-center justify-between gap-2 rounded-lg border border-border p-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {member.fullName}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {member.designation || ROLE_DISPLAY_NAMES[member.role]}
                  </p>
                </div>
                <Badge variant={member.isActive ? "outline" : "secondary"}>
                  {ROLE_DISPLAY_NAMES[member.role]}
                </Badge>
              </div>
            ))}
            <Button asChild className="w-full" variant="secondary" size="sm">
              <Link href={href("/admin/staff")}>
                <UserCog className="h-4 w-4" />
                Manage Staff & Create Accounts
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Quick Module Launchers */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Settings className="h-4 w-4 text-primary" />
              Campus Branding & Shifts
            </CardTitle>
            <CardDescription className="text-xs">
              Edit registration/EMIS details, Morning & Evening shifts, accent
              theme, and school logo.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild size="sm" variant="outline" className="w-full">
              <Link href={href("/admin/settings")}>Open Campus Settings</Link>
            </Button>
          </CardContent>
        </Card>

        <Card id="admissions">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <GraduationCap className="h-4 w-4 text-primary" />
              Admissions, Kinship & Certificates
            </CardTitle>
            <CardDescription className="text-xs">
              {data.counts.pendingInquiries} open inquiries •{" "}
              {data.counts.activeStudents} students in {data.counts.families}{" "}
              households. Run tests, link CNIC siblings, promote batches &
              issue QR certificates.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-2">
            <Button asChild size="sm" variant="outline">
              <Link href={href("/admin/admissions")}>Admissions</Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href={href("/admin/students")}>Students</Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href={href("/admin/students/promote")}>Promote</Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href={href("/admin/certificates")}>Certificates</Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Banknote className="h-4 w-4 text-primary" />
              Fees, Barcoded Challans & Counter POS
            </CardTitle>
            <CardDescription className="text-xs">
              Generate monthly challans, apply sibling concessions, collect cash
              with Code 128 barcodes & reconcile JazzCash/EasyPaisa payments.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-3 gap-2">
            <Button asChild size="sm" variant="outline">
              <Link href={href("/accountant")}>POS</Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href={href("/accountant/challans")}>Challans</Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href={href("/accountant/structures")}>Setup</Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <BookOpen className="h-4 w-4 text-primary" />
              Attendance, Timetable & Exams
            </CardTitle>
            <CardDescription className="text-xs">
              Mark shift attendance with absent SMS/WhatsApp queues, manage
              conflict-free timetables, enter marks & publish A4 result cards.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-3 gap-2">
            <Button asChild size="sm" variant="outline">
              <Link href={href("/teacher")}>Attendance</Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href={href("/teacher/timetable")}>Timetable</Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href={href("/teacher/exams")}>Exams</Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <MessageSquare className="h-4 w-4 text-primary" />
              Branded SMS &amp; WhatsApp Alerts
            </CardTitle>
            <CardDescription className="text-xs">
              Edit school templates, send bulk announcements, queue overdue fee
              defaulter &amp; birthday alerts, and dispatch outbox credits.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild size="sm" variant="outline" className="w-full">
              <Link href={href("/admin/communications")}>Open Communications Hub</Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="h-4 w-4 text-primary" />
              Operational Reports &amp; Audit Trail
            </CardTitle>
            <CardDescription className="text-xs">
              Review fee collection rates, 30-day attendance analytics,
              download CSV reports &amp; inspect security audit logs.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild size="sm" variant="outline" className="w-full">
              <Link href={href("/admin/reports")}>Open Reports &amp; Audit Trail</Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Credit Allocation Ledger */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <MessageSquare className="h-4 w-4 text-primary" />
            Recent SMS & WhatsApp Credit Allocations
          </CardTitle>
          <CardDescription>
            Platform-issued communication credits for your campus alerts.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.recentCredits.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No credit allocation entries recorded yet.
            </p>
          ) : (
            <div className="space-y-2">
              {data.recentCredits.map((entry) => (
                <div
                  key={entry.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary" className="uppercase">
                      {entry.channel}
                    </Badge>
                    <span className="font-medium">{entry.reason}</span>
                  </div>
                  <div className="flex items-center gap-3 tabular-nums">
                    <span className="font-semibold text-emerald-700">
                      {entry.credits_delta >= 0
                        ? `+${entry.credits_delta}`
                        : entry.credits_delta}
                    </span>
                    <span className="text-muted-foreground">
                      Balance: {entry.balance_after}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function SchoolAdminDashboardPage(props: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="h-64 animate-pulse rounded-xl bg-card border border-border" />
      }
    >
      <SchoolAdminContent params={props.params} />
    </Suspense>
  );
}
