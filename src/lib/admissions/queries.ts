import "server-only";
import type { AuthenticatedTenantContext } from "@/lib/auth/dal";
import { getAppDomainConfig, hasServiceRoleEnv } from "@/lib/env";
import { canAdmitStudentsWithinPlan } from "@/lib/admissions/schemas";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getPublicSubscriptionPlans } from "@/lib/tenant/context";
import type {
  AcademicYear,
  AdmissionInquiry,
  Family,
  SchoolClass,
  SchoolSection,
  Student,
  StudentCertificate,
  StudentLifecycleEvent,
  SubscriptionPlan,
} from "@/types/database";

export interface FamilySummaryWithSiblings extends Family {
  students: Array<
    Pick<
      Student,
      "id" | "full_name" | "admission_no" | "class_id" | "section_id" | "status" | "sibling_order"
    >
  >;
}

export interface StudentDirectoryRow extends Student {
  family: Family | null;
  classRow: SchoolClass | null;
  sectionRow: SchoolSection | null;
  academicYearRow: AcademicYear | null;
  siblingCount: number;
}

export interface AdmissionsPageData {
  inquiries: AdmissionInquiry[];
  families: FamilySummaryWithSiblings[];
  classes: SchoolClass[];
  sections: SchoolSection[];
  years: AcademicYear[];
  activeStudentCount: number;
  maxStudentsLimit: number | null;
  remainingStudentSlots: number | null;
  canAdmitMoreStudents: boolean;
  serviceRoleConfigured: boolean;
}

export interface StudentsDirectoryData {
  students: StudentDirectoryRow[];
  families: FamilySummaryWithSiblings[];
  classes: SchoolClass[];
  sections: SchoolSection[];
  years: AcademicYear[];
  activeStudentCount: number;
  maxStudentsLimit: number | null;
  remainingStudentSlots: number | null;
  canAdmitMoreStudents: boolean;
  serviceRoleConfigured: boolean;
}

export interface StudentProfileData {
  student: StudentDirectoryRow;
  siblings: StudentDirectoryRow[];
  events: StudentLifecycleEvent[];
  certificates: StudentCertificate[];
  classes: SchoolClass[];
  sections: SchoolSection[];
  years: AcademicYear[];
  rootDomain: string;
  protocol: "http" | "https";
  serviceRoleConfigured: boolean;
}

export interface CertificateListRow extends StudentCertificate {
  student: Pick<
    Student,
    "id" | "full_name" | "admission_no" | "status" | "class_id" | "date_of_birth"
  > | null;
  family: Pick<Family, "father_name" | "father_cnic"> | null;
}

export interface CertificatesPageData {
  certificates: CertificateListRow[];
  students: StudentDirectoryRow[];
  classes: SchoolClass[];
  rootDomain: string;
  protocol: "http" | "https";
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

async function fetchCoreAcademicAndFamilyData(tenantId: string) {
  const supabase = await createSupabaseServerClient();
  const [classesRes, sectionsRes, yearsRes, familiesRes, studentsRes] =
    await Promise.all([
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
        .from("academic_years")
        .select("*")
        .eq("tenant_id", tenantId)
        .order("start_date", { ascending: false }),
      supabase
        .from("families")
        .select("*")
        .eq("tenant_id", tenantId)
        .order("created_at", { ascending: false }),
      supabase
        .from("students")
        .select("*")
        .eq("tenant_id", tenantId)
        .order("created_at", { ascending: false }),
    ]);

  const classes = (classesRes.data as SchoolClass[] | null) ?? [];
  const sections = (sectionsRes.data as SchoolSection[] | null) ?? [];
  const years = (yearsRes.data as AcademicYear[] | null) ?? [];
  const families = (familiesRes.data as Family[] | null) ?? [];
  const students = (studentsRes.data as Student[] | null) ?? [];

  const siblingsByFamilyId = new Map<
    string,
    FamilySummaryWithSiblings["students"]
  >();
  for (const st of students) {
    const arr = siblingsByFamilyId.get(st.family_id) ?? [];
    arr.push({
      id: st.id,
      full_name: st.full_name,
      admission_no: st.admission_no,
      class_id: st.class_id,
      section_id: st.section_id,
      status: st.status,
      sibling_order: st.sibling_order,
    });
    siblingsByFamilyId.set(st.family_id, arr);
  }

  const familiesWithSiblings: FamilySummaryWithSiblings[] = families.map(
    (fam) => ({
      ...fam,
      students: siblingsByFamilyId.get(fam.id) ?? [],
    })
  );

  const familyMap = new Map(families.map((f) => [f.id, f]));
  const classMap = new Map(classes.map((c) => [c.id, c]));
  const sectionMap = new Map(sections.map((s) => [s.id, s]));
  const yearMap = new Map(years.map((y) => [y.id, y]));

  const studentRows: StudentDirectoryRow[] = students.map((st) => ({
    ...st,
    family: familyMap.get(st.family_id) ?? null,
    classRow: classMap.get(st.class_id) ?? null,
    sectionRow: st.section_id ? sectionMap.get(st.section_id) ?? null : null,
    academicYearRow: st.academic_year_id
      ? yearMap.get(st.academic_year_id) ?? null
      : null,
    siblingCount: siblingsByFamilyId.get(st.family_id)?.length ?? 1,
  }));

  const activeStudentCount = students.filter((s) => s.status === "active").length;

  return {
    classes,
    sections,
    years,
    familiesWithSiblings,
    studentRows,
    activeStudentCount,
  };
}

export async function getAdmissionsPageData(
  ctx: AuthenticatedTenantContext
): Promise<AdmissionsPageData> {
  const supabase = await createSupabaseServerClient();
  const [core, inquiriesRes, plan] = await Promise.all([
    fetchCoreAcademicAndFamilyData(ctx.tenant.id),
    supabase
      .from("admission_inquiries")
      .select("*")
      .eq("tenant_id", ctx.tenant.id)
      .order("created_at", { ascending: false }),
    fetchTenantPlan(ctx.tenant.subscription_plan_id),
  ]);

  const effectiveLimit =
    ctx.tenant.max_students_override ?? plan?.max_students ?? null;
  const quota = canAdmitStudentsWithinPlan(
    core.activeStudentCount,
    1,
    effectiveLimit
  );

  return {
    inquiries: (inquiriesRes.data as AdmissionInquiry[] | null) ?? [],
    families: core.familiesWithSiblings,
    classes: core.classes,
    sections: core.sections,
    years: core.years,
    activeStudentCount: core.activeStudentCount,
    maxStudentsLimit: quota.limit,
    remainingStudentSlots: quota.remaining,
    canAdmitMoreStudents: quota.allowed,
    serviceRoleConfigured: hasServiceRoleEnv(),
  };
}

export async function getStudentsAndKinshipData(
  ctx: AuthenticatedTenantContext
): Promise<StudentsDirectoryData> {
  const [core, plan] = await Promise.all([
    fetchCoreAcademicAndFamilyData(ctx.tenant.id),
    fetchTenantPlan(ctx.tenant.subscription_plan_id),
  ]);

  const effectiveLimit =
    ctx.tenant.max_students_override ?? plan?.max_students ?? null;
  const quota = canAdmitStudentsWithinPlan(
    core.activeStudentCount,
    1,
    effectiveLimit
  );

  return {
    students: core.studentRows,
    families: core.familiesWithSiblings,
    classes: core.classes,
    sections: core.sections,
    years: core.years,
    activeStudentCount: core.activeStudentCount,
    maxStudentsLimit: quota.limit,
    remainingStudentSlots: quota.remaining,
    canAdmitMoreStudents: quota.allowed,
    serviceRoleConfigured: hasServiceRoleEnv(),
  };
}

export async function getStudentProfileData(
  ctx: AuthenticatedTenantContext,
  studentId: string
): Promise<StudentProfileData | null> {
  const supabase = await createSupabaseServerClient();
  const [core, eventsRes, certsRes] = await Promise.all([
    fetchCoreAcademicAndFamilyData(ctx.tenant.id),
    supabase
      .from("student_lifecycle_events")
      .select("*")
      .eq("tenant_id", ctx.tenant.id)
      .eq("student_id", studentId)
      .order("occurred_at", { ascending: false }),
    supabase
      .from("student_certificates")
      .select("*")
      .eq("tenant_id", ctx.tenant.id)
      .eq("student_id", studentId)
      .order("created_at", { ascending: false }),
  ]);

  const student = core.studentRows.find((s) => s.id === studentId);
  if (!student) return null;

  const siblings = core.studentRows.filter(
    (s) => s.family_id === student.family_id && s.id !== student.id
  );
  const { rootDomain, protocol } = getAppDomainConfig();

  return {
    student,
    siblings,
    events: (eventsRes.data as StudentLifecycleEvent[] | null) ?? [],
    certificates: (certsRes.data as StudentCertificate[] | null) ?? [],
    classes: core.classes,
    sections: core.sections,
    years: core.years,
    rootDomain,
    protocol,
    serviceRoleConfigured: hasServiceRoleEnv(),
  };
}

export async function getCertificatesPageData(
  ctx: AuthenticatedTenantContext
): Promise<CertificatesPageData> {
  const supabase = await createSupabaseServerClient();
  const [core, certsRes] = await Promise.all([
    fetchCoreAcademicAndFamilyData(ctx.tenant.id),
    supabase
      .from("student_certificates")
      .select("*")
      .eq("tenant_id", ctx.tenant.id)
      .order("created_at", { ascending: false }),
  ]);

  const studentMap = new Map(core.studentRows.map((s) => [s.id, s]));
  const certificates: CertificateListRow[] = (
    (certsRes.data as StudentCertificate[] | null) ?? []
  ).map((cert) => {
    const st = studentMap.get(cert.student_id) ?? null;
    return {
      ...cert,
      student: st
        ? {
            id: st.id,
            full_name: st.full_name,
            admission_no: st.admission_no,
            status: st.status,
            class_id: st.class_id,
            date_of_birth: st.date_of_birth,
          }
        : null,
      family: st?.family
        ? {
            father_name: st.family.father_name,
            father_cnic: st.family.father_cnic,
          }
        : null,
    };
  });

  const { rootDomain, protocol } = getAppDomainConfig();

  return {
    certificates,
    students: core.studentRows,
    classes: core.classes,
    rootDomain,
    protocol,
  };
}

