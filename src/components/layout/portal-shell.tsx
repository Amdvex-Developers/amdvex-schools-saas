"use client";

import { useLayoutEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowUpCircle,
  Award,
  Banknote,
  BookOpen,
  Briefcase,
  Building2,
  CalendarCheck,
  ClipboardCheck,
  CreditCard,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Settings,
  ShieldCheck,
  UserCog,
  Users,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { signOutAction } from "@/lib/auth/actions";
import { normalizePortalPath } from "@/lib/school-admin/schemas";
import {
  getTenantBasePathFromPathname,
  toTenantHref,
} from "@/lib/tenant/host";
import { ROLE_DISPLAY_NAMES } from "@/lib/tenant/subscription";
import { cn } from "@/lib/utils";
import type { AppRole } from "@/types/database";

interface NavItem {
  label: string;
  href: string;
  icon:
  | "dashboard"
  | "admissions"
  | "students"
  | "promote"
  | "certificates"
  | "staff"
  | "fees"
  | "attendance"
  | "exams"
  | "comms"
  | "settings"
  | "super"
  | "broker";
  badge?: string;
}

function renderIcon(icon: NavItem["icon"]) {
  const props = { className: "h-4 w-4 shrink-0" };
  switch (icon) {
    case "dashboard":
      return <LayoutDashboard {...props} />;
    case "admissions":
      return <ClipboardCheck {...props} />;
    case "students":
      return <Users {...props} />;
    case "promote":
      return <ArrowUpCircle {...props} />;
    case "certificates":
      return <Award {...props} />;
    case "staff":
      return <UserCog {...props} />;
    case "fees":
      return <Banknote {...props} />;
    case "attendance":
      return <CalendarCheck {...props} />;
    case "exams":
      return <BookOpen {...props} />;
    case "comms":
      return <MessageSquare {...props} />;
    case "settings":
      return <Settings {...props} />;
    case "super":
      return <ShieldCheck {...props} />;
    case "broker":
      return <Briefcase {...props} />;
  }
}

export function getNavItemsForRole(role: AppRole): NavItem[] {
  switch (role) {
    case "super_admin":
      return [
        { label: "Platform Overview", href: "/super-admin", icon: "super" },
        { label: "Broker View", href: "/broker", icon: "broker" },
        { label: "Provision Campus", href: "/onboarding", icon: "admissions" },
      ];
    case "broker":
      return [
        { label: "Partner Overview", href: "/broker", icon: "broker" },
        {
          label: "Request Onboarding",
          href: "/broker#request-onboarding",
          icon: "admissions",
        },
      ];
    case "school_admin":
      return [
        { label: "Principal Dashboard", href: "/admin", icon: "dashboard" },
        { label: "Admissions & Tests", href: "/admin/admissions", icon: "admissions" },
        { label: "Students & Kinship", href: "/admin/students", icon: "students" },
        { label: "Bulk Promotion", href: "/admin/students/promote", icon: "promote" },
        { label: "QR Certificates", href: "/admin/certificates", icon: "certificates" },
        { label: "Academic Setup", href: "/admin/academics", icon: "exams" },
        { label: "Staff & Roles", href: "/admin/staff", icon: "staff" },
        { label: "SMS & WhatsApp", href: "/admin/communications", icon: "comms" },
        { label: "Audit & Reports", href: "/admin/reports", icon: "super" },
        { label: "Campus Settings", href: "/admin/settings", icon: "settings" },
        { label: "Counter Cash POS", href: "/accountant", icon: "fees" },
        { label: "Fee Challans", href: "/accountant/challans", icon: "fees" },
        { label: "Fee & Gateway Setup", href: "/accountant/structures", icon: "settings" },
        { label: "Daily Attendance", href: "/teacher", icon: "attendance" },
        { label: "Class Timetable", href: "/teacher/timetable", icon: "exams" },
        { label: "Exams & Result Cards", href: "/teacher/exams", icon: "certificates" },
      ];
    case "accountant":
      return [
        { label: "Counter Cash POS", href: "/accountant", icon: "fees" },
        { label: "Fee Challans", href: "/accountant/challans", icon: "dashboard" },
        { label: "Fee & Scholarship Setup", href: "/accountant/structures", icon: "settings" },
      ];
    case "teacher":
      return [
        { label: "Daily Attendance", href: "/teacher", icon: "attendance" },
        { label: "Class Timetable", href: "/teacher/timetable", icon: "dashboard" },
        { label: "Exams & Result Cards", href: "/teacher/exams", icon: "exams" },
      ];
    case "parent":
      return [
        { label: "My Children", href: "/parent", icon: "admissions" },
        { label: "Fee Challans & Pay Online", href: "/parent#fees", icon: "fees" },
        { label: "Attendance & Results", href: "/parent#academics", icon: "exams" },
      ];
  }
}

interface PortalShellProps {
  workspaceName: string;
  workspaceSublabel: string;
  accentColor?: string;
  userName: string;
  userEmail: string | null;
  role: AppRole;
  isSuperAdmin?: boolean;
  superAdminSchools?: Array<{ slug: string; name: string }>;
  subscriptionBadge?: {
    label: string;
    variant: "success" | "warning" | "secondary";
  };
  signOutRedirect?: string;
  children: ReactNode;
}

export function PortalShell({
  workspaceName,
  workspaceSublabel,
  accentColor = "#065F46",
  userName,
  userEmail,
  role,
  isSuperAdmin = false,
  superAdminSchools = [],
  subscriptionBadge,
  signOutRedirect = "/login",
  children,
}: PortalShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [selectedSchoolSlug, setSelectedSchoolSlug] = useState("");
  const router = useRouter();
  const rawPathname = usePathname();
  const activePath = normalizePortalPath(rawPathname);
  const basePath = getTenantBasePathFromPathname(rawPathname);
  const navItems = getNavItemsForRole(role);

  useLayoutEffect(() => {
    return () => {
      setMobileOpen(false);
    };
  }, []);

  function isNavActive(href: string): boolean {
    if (href.includes("#")) return false;
    const baseHref = href.split("?")[0];
    if (
      baseHref === "/admin" ||
      baseHref === "/super-admin" ||
      baseHref === "/broker" ||
      baseHref === "/accountant" ||
      baseHref === "/teacher"
    ) {
      return activePath === baseHref;
    }
    if (baseHref === "/admin/students") {
      return (
        activePath === "/admin/students" ||
        (activePath.startsWith("/admin/students/") &&
          !activePath.startsWith("/admin/students/promote"))
      );
    }
    return activePath === baseHref || activePath.startsWith(`${baseHref}/`);
  }

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-card border-r border-border">
      <div className="space-y-5 p-4 overflow-y-auto">
        <div className="flex items-center gap-3 px-2 pt-1">
          <div
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white"
            style={{ backgroundColor: accentColor }}
          >
            <GraduationCap className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate font-heading text-sm font-bold text-foreground">
              {workspaceName}
            </p>
            <p className="truncate font-mono text-[11px] text-muted-foreground">
              {workspaceSublabel}
            </p>
          </div>
        </div>

        <nav className="space-y-0.5">
          {navItems.map((item) => {
            const active = isNavActive(item.href);
            const targetHref =
              role === "super_admin" || role === "broker"
                ? item.href
                : toTenantHref(item.href, basePath);
            return (
              <Link
                key={item.label}
                href={targetHref}
                prefetch={false}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  "flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  active
                    ? "bg-accent text-accent-foreground font-semibold border border-emerald-200/80"
                    : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                )}
              >
                <span className="flex items-center gap-2.5 truncate">
                  {renderIcon(item.icon)}
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge ? (
                  <Badge variant="secondary" className="ml-2 text-[10px] px-1.5 py-0">
                    {item.badge}
                  </Badge>
                ) : null}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-border p-4 space-y-3">
        {subscriptionBadge ? (
          <div className="flex items-center justify-between rounded-lg border border-border bg-background px-3 py-2">
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <CreditCard className="h-3.5 w-3.5" />
              Status
            </span>
            <Badge variant={subscriptionBadge.variant}>
              {subscriptionBadge.label}
            </Badge>
          </div>
        ) : null}

        <div className="px-1">
          <p className="truncate text-sm font-medium text-foreground">{userName}</p>
          <p className="truncate text-xs text-muted-foreground">
            {isSuperAdmin ? "Platform Super Admin" : ROLE_DISPLAY_NAMES[role]}
          </p>
          {userEmail ? (
            <p className="truncate font-mono text-[11px] text-muted-foreground">
              {userEmail}
            </p>
          ) : null}
        </div>

        <form action={signOutAction.bind(null, signOutRedirect)}>
          <Button type="submit" variant="outline" size="sm" className="w-full">
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </Button>
        </form>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-background">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block lg:w-68 lg:shrink-0">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 w-72 max-w-[85vw]">{sidebarContent}</div>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-border bg-card/95 px-4 backdrop-blur-xs lg:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border lg:hidden"
              aria-label="Toggle navigation"
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>

            {isSuperAdmin && role !== "super_admin" ? (
              <Button asChild variant="outline" size="sm" className="shrink-0">
                <Link href="/super-admin">
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back to Super Admin
                </Link>
              </Button>
            ) : null}

            <span className="truncate font-heading text-sm font-semibold text-foreground lg:hidden">
              {workspaceName}
            </span>
            <Badge variant="outline" className="hidden sm:inline-flex shrink-0">
              {isSuperAdmin && role !== "super_admin"
                ? "Super Admin • Campus Access"
                : ROLE_DISPLAY_NAMES[role]}
            </Badge>
          </div>

          <div className="flex items-center gap-2.5 text-xs text-muted-foreground shrink-0">
            {role === "super_admin" ? (
              <div className="flex items-center gap-2">
                {superAdminSchools.length > 0 ? (
                  <div className="flex items-center gap-1.5">
                    <Building2 className="hidden sm:block h-3.5 w-3.5 text-primary" />
                    <select
                      aria-label="School Admin Switcher"
                      value={selectedSchoolSlug}
                      onChange={(e) => {
                        const slug = e.target.value;
                        setSelectedSchoolSlug(slug);
                        if (slug) {
                          router.push(`/tenant/${slug}/dashboard`);
                        }
                      }}
                      className="h-8 max-w-[200px] rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer"
                    >
                      <option value="">School Admin ▾</option>
                      {superAdminSchools.map((s) => (
                        <option key={s.slug} value={s.slug}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <Button asChild variant="outline" size="sm">
                    <Link href="#schools">School Admin</Link>
                  </Button>
                )}
              </div>
            ) : null}

            <span className="hidden md:inline font-mono text-[11px]">
              RLS Active
            </span>
            <span
              className="h-2 w-2 rounded-full shrink-0"
              style={{ backgroundColor: accentColor }}
            />
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
