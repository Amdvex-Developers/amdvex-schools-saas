import "server-only";
import { toSafeWhatsAppView } from "@/lib/comms/templates-server";
import { hasR2Env, hasServiceRoleEnv } from "@/lib/env";
import type { AuthenticatedTenantContext } from "@/lib/auth/dal";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getPublicSubscriptionPlans } from "@/lib/tenant/context";
import {
  buildCampusSetupChecklist,
  canAddStaffWithinPlan,
  type SetupChecklistItem,
} from "@/lib/school-admin/schemas";
import type {
  AcademicYear,
  ClassSubject,
  NotificationChannel,
  SchoolClass,
  SchoolRole,
  SchoolSection,
  StaffMemberView,
  Subject,
  SubscriptionPlan,
  TenantWhatsAppConfig,
} from "@/types/database";

export interface TenantCreditLogEntry {
  id: string;
  channel: NotificationChannel;
  credits_delta: number;
  balance_after: number;
  reason: string;
  created_at: string;
}

export interface SchoolAdminDashboardData {
  plan: SubscriptionPlan | null;
  counts: {
    activeStudents: number;
    families: number;
    pendingInquiries: number;
    activeStaff: number;
    classes: number;
    sections: number;
    subjects: number;
  };
  setupChecklist: SetupChecklistItem[];
  recentCredits: TenantCreditLogEntry[];
  staffPreview: StaffMemberView[];
}

export interface SchoolStaffPageData {
  staff: StaffMemberView[];
  activeStaffCount: number;
  maxStaffLimit: number | null;
  remainingStaffSlots: number | null;
  canAddMoreStaff: boolean;
  serviceRoleConfigured: boolean;
}

export interface SchoolAcademicsPageData {
  years: AcademicYear[];
  classes: SchoolClass[];
  sections: SchoolSection[];
  subjects: Subject[];
  classSubjects: ClassSubject[];
  teachers: StaffMemberView[];
  studentCountsByClass: Record<string, number>;
  studentCountsBySection: Record<string, number>;
}

async function fetchTenantStaffList(
  tenantId: string
): Promise<StaffMemberView[]> {
  const supabase = await createSupabaseServerClient();
  const { data: memberships, error: memErr } = await supabase
    .from("tenant_memberships")
    .select(
      "id, tenant_id, user_id, role, is_active, employee_code, designation, created_at"
    )
    .eq("tenant_id", tenantId)
    .in("role", ["school_admin", "accountant", "teacher"])
    .order("created_at", { ascending: true });

  if (memErr || !memberships || memberships.length === 0) {
    return [];
  }

  const userIds = memberships.map((m) => m.user_id as string);
  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, full_name, email, phone, cnic")
    .in("id", userIds);

  const profileMap = new Map(
    (profiles ?? []).map((p) => [
      p.id as string,
      p as {
        id: string;
        full_name: string;
        email: string | null;
        phone: string | null;
        cnic: string | null;
      },
    ])
  );

  return memberships.map((m) => {
    const profile = profileMap.get(m.user_id as string);
    return {
      membershipId: m.id as string,
      userId: m.user_id as string,
      fullName: profile?.full_name ?? "Campus User",
      email: profile?.email ?? null,
      phone: profile?.phone ?? null,
      cnic: profile?.cnic ?? null,
      role: m.role as SchoolRole,
      isActive: Boolean(m.is_active),
      employeeCode: (m.employee_code as string | null) ?? null,
      designation: (m.designation as string | null) ?? null,
      createdAt: (m.created_at as string) ?? "",
    };
  });
}

async function fetchTenantPlan(
  planId: string | null
): Promise<SubscriptionPlan | null> {
  if (!planId) return null;
  const plans = await getPublicSubscriptionPlans();
  const cached = plans.find((p) => p.id === planId);
  if (cached) return cached;

  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("subscription_plans")
    .select("*")
    .eq("id", planId)
    .maybeSingle();
  return (data as SubscriptionPlan | null) ?? null;
}

export async function getSchoolAdminDashboardData(
  ctx: AuthenticatedTenantContext
): Promise<SchoolAdminDashboardData> {
  const supabase = await createSupabaseServerClient();
  const tenantId = ctx.tenant.id;

  const [
    plan,
    staff,
    studentsRes,
    familiesRes,
    inquiriesRes,
    yearsRes,
    classesRes,
    sectionsRes,
    subjectsRes,
    creditsRes,
  ] = await Promise.all([
    fetchTenantPlan(ctx.tenant.subscription_plan_id),
    fetchTenantStaffList(tenantId),
    supabase
      .from("students")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .eq("status", "active"),
    supabase
      .from("families")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId),
    supabase
      .from("admission_inquiries")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .in("status", ["new", "entry_test_scheduled", "entry_test_passed"]),
    supabase
      .from("academic_years")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .eq("is_current", true),
    supabase
      .from("classes")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId),
    supabase
      .from("sections")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId),
    supabase
      .from("subjects")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId),
    supabase
      .from("credit_allocations")
      .select("id, channel, credits_delta, balance_after, reason, created_at")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false })
      .limit(5),
  ]);

  const activeStaffCount = staff.filter((s) => s.isActive).length;
  const classesCount = classesRes.count ?? 0;
  const sectionsCount = sectionsRes.count ?? 0;
  const subjectsCount = subjectsRes.count ?? 0;

  const setupChecklist = buildCampusSetupChecklist({
    hasAddressAndPhone: Boolean(ctx.tenant.address && ctx.tenant.phone),
    hasCurrentYear: (yearsRes.count ?? 0) > 0,
    classesCount,
    sectionsCount,
    subjectsCount,
    staffCount: activeStaffCount,
  });

  return {
    plan,
    counts: {
      activeStudents: studentsRes.count ?? 0,
      families: familiesRes.count ?? 0,
      pendingInquiries: inquiriesRes.count ?? 0,
      activeStaff: activeStaffCount,
      classes: classesCount,
      sections: sectionsCount,
      subjects: subjectsCount,
    },
    setupChecklist,
    recentCredits: (creditsRes.data as TenantCreditLogEntry[] | null) ?? [],
    staffPreview: staff.slice(0, 6),
  };
}

export async function getCampusSettingsData(ctx: AuthenticatedTenantContext) {
  const supabase = await createSupabaseServerClient();
  const [plan, waConfigRes] = await Promise.all([
    fetchTenantPlan(ctx.tenant.subscription_plan_id),
    supabase
      .from("tenant_whatsapp_configs")
      .select("*")
      .eq("tenant_id", ctx.tenant.id)
      .maybeSingle(),
  ]);

  return {
    tenant: ctx.tenant,
    plan,
    r2Configured: hasR2Env(),
    whatsappConfig: toSafeWhatsAppView(
      (waConfigRes.data as TenantWhatsAppConfig | null) ?? null,
      ctx.tenant.phone
    ),
  };
}

export async function getSchoolStaffData(
  ctx: AuthenticatedTenantContext
): Promise<SchoolStaffPageData> {
  const [staff, plan] = await Promise.all([
    fetchTenantStaffList(ctx.tenant.id),
    fetchTenantPlan(ctx.tenant.subscription_plan_id),
  ]);

  const activeStaffCount = staff.filter((s) => s.isActive).length;
  const quota = canAddStaffWithinPlan(activeStaffCount, plan?.max_staff);

  return {
    staff,
    activeStaffCount,
    maxStaffLimit: quota.limit,
    remainingStaffSlots: quota.remaining,
    canAddMoreStaff: quota.allowed,
    serviceRoleConfigured: hasServiceRoleEnv(),
  };
}

export async function getSchoolAcademicsData(
  ctx: AuthenticatedTenantContext
): Promise<SchoolAcademicsPageData> {
  const supabase = await createSupabaseServerClient();
  const tenantId = ctx.tenant.id;

  const [
    yearsRes,
    classesRes,
    sectionsRes,
    subjectsRes,
    classSubjectsRes,
    studentsRes,
    staff,
  ] = await Promise.all([
    supabase
      .from("academic_years")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("start_date", { ascending: false }),
    supabase
      .from("classes")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("level_order", { ascending: true }),
    supabase
      .from("sections")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("shift", { ascending: true })
      .order("name", { ascending: true }),
    supabase
      .from("subjects")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("name", { ascending: true }),
    supabase
      .from("class_subjects")
      .select("*")
      .eq("tenant_id", tenantId),
    supabase
      .from("students")
      .select("class_id, section_id")
      .eq("tenant_id", tenantId)
      .eq("status", "active"),
    fetchTenantStaffList(tenantId),
  ]);

  const studentCountsByClass: Record<string, number> = {};
  const studentCountsBySection: Record<string, number> = {};

  for (const row of studentsRes.data ?? []) {
    const classId = row.class_id as string | null;
    const sectionId = row.section_id as string | null;
    if (classId) {
      studentCountsByClass[classId] = (studentCountsByClass[classId] ?? 0) + 1;
    }
    if (sectionId) {
      studentCountsBySection[sectionId] =
        (studentCountsBySection[sectionId] ?? 0) + 1;
    }
  }

  return {
    years: (yearsRes.data as AcademicYear[] | null) ?? [],
    classes: (classesRes.data as SchoolClass[] | null) ?? [],
    sections: (sectionsRes.data as SchoolSection[] | null) ?? [],
    subjects: (subjectsRes.data as Subject[] | null) ?? [],
    classSubjects: (classSubjectsRes.data as ClassSubject[] | null) ?? [],
    teachers: staff.filter(
      (member) =>
        member.isActive &&
        (member.role === "teacher" || member.role === "school_admin")
    ),
    studentCountsByClass,
    studentCountsBySection,
  };
}

