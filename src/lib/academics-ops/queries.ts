import "server-only";
import type { ResultCardPdfInput } from "@/lib/academics-ops/result-card-pdf";
import type { AuthenticatedTenantContext } from "@/lib/auth/dal";
import { hasServiceRoleEnv } from "@/lib/env";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "@/lib/supabase/server";
import type {
  AcademicYear,
  AttendanceRecord,
  AttendanceSession,
  ClassSubject,
  ExamDateSheetEntry,
  ExamMark,
  ExamResultSummary,
  ExamTerm,
  Family,
  GradingScale,
  NotificationLog,
  SchoolClass,
  SchoolSection,
  Student,
  Subject,
  TimetableSlot,
} from "@/types/database";

export interface TeacherDisplayOption {
  id: string;
  fullName: string;
}

export interface TimetableSlotJoinedRow extends TimetableSlot {
  className: string;
  sectionName: string;
  subjectName: string;
  subjectCode: string | null;
  teacherName: string | null;
}

export interface DateSheetJoinedRow extends ExamDateSheetEntry {
  className: string;
  subjectName: string;
}

export interface ExamResultSummaryJoinedRow extends ExamResultSummary {
  studentName: string;
  admissionNo: string;
  fatherName: string;
  className: string;
  sectionName: string | null;
  termName: string;
  isPublished: boolean;
  totalClassStudents: number;
  subjectMarks: Array<{
    subjectId: string;
    subjectName: string;
    maxMarks: number;
    obtainedMarks: number | null;
    isAbsent: boolean;
    remarks: string | null;
  }>;
}

export interface TeacherWorkspaceData {
  classes: SchoolClass[];
  sections: SchoolSection[];
  subjects: Subject[];
  classSubjects: ClassSubject[];
  years: AcademicYear[];
  teachers: TeacherDisplayOption[];
  students: Array<
    Pick<
      Student,
      | "id"
      | "full_name"
      | "admission_no"
      | "roll_no"
      | "class_id"
      | "section_id"
      | "shift"
      | "family_id"
      | "status"
    > & {
      className: string;
      sectionName: string | null;
      fatherName: string;
      fatherPhone: string;
    }
  >;
  attendanceSessions: AttendanceSession[];
  attendanceRecords: AttendanceRecord[];
  timetableSlots: TimetableSlotJoinedRow[];
  gradingScales: GradingScale[];
  examTerms: ExamTerm[];
  dateSheetEntries: DateSheetJoinedRow[];
  examMarks: ExamMark[];
  resultSummaries: ExamResultSummaryJoinedRow[];
  notificationLogs: NotificationLog[];
  metrics: {
    todaySessionsCount: number;
    todayPresentCount: number;
    todayAbsentCount: number;
    publishedTermsCount: number;
  };
}

export interface ParentAcademicsData {
  students: Array<
    Pick<
      Student,
      "id" | "full_name" | "admission_no" | "class_id" | "section_id" | "shift"
    > & { className: string; sectionName: string | null }
  >;
  attendanceRecords: Array<
    AttendanceRecord & { studentName: string; className: string }
  >;
  attendanceSummary: {
    totalDays: number;
    presentDays: number;
    absentDays: number;
    lateDays: number;
    leaveDays: number;
    percentage: number | null;
  };
  timetableSlots: TimetableSlotJoinedRow[];
  examTerms: ExamTerm[];
  dateSheetEntries: DateSheetJoinedRow[];
  resultSummaries: ExamResultSummaryJoinedRow[];
  notificationLogs: Array<NotificationLog & { studentName: string }>;
}

async function fetchTenantTeacherDisplayList(
  tenantId: string,
  fallbackUser: { id: string; fullName: string }
): Promise<TeacherDisplayOption[]> {
  if (hasServiceRoleEnv()) {
    const admin = createSupabaseAdminClient();
    const { data: memberships } = await admin
      .from("tenant_memberships")
      .select("user_id")
      .eq("tenant_id", tenantId)
      .eq("is_active", true)
      .in("role", ["teacher", "school_admin"]);

    const ids = (memberships ?? []).map((m) => m.user_id as string);
    if (ids.length === 0) return [fallbackUser];

    const { data: profiles } = await admin
      .from("profiles")
      .select("id, full_name")
      .in("id", ids)
      .order("full_name", { ascending: true });

    const list = (profiles ?? []).map((p) => ({
      id: p.id as string,
      fullName: p.full_name as string,
    }));
    return list.length > 0 ? list : [fallbackUser];
  }

  return [fallbackUser];
}

function buildJoinedResultSummaries(input: {
  summaries: ExamResultSummary[];
  students: Array<
    Pick<Student, "id" | "full_name" | "admission_no" | "class_id" | "section_id" | "family_id">
  >;
  families: Array<Pick<Family, "id" | "father_name">>;
  classes: SchoolClass[];
  sections: SchoolSection[];
  subjects: Subject[];
  terms: ExamTerm[];
  marks: ExamMark[];
}): ExamResultSummaryJoinedRow[] {
  const studentMap = new Map(input.students.map((s) => [s.id, s]));
  const familyMap = new Map(input.families.map((f) => [f.id, f]));
  const classMap = new Map(input.classes.map((c) => [c.id, c]));
  const sectionMap = new Map(input.sections.map((s) => [s.id, s]));
  const subjectMap = new Map(input.subjects.map((s) => [s.id, s]));
  const termMap = new Map(input.terms.map((t) => [t.id, t]));

  const countByTermClass = new Map<string, number>();
  for (const s of input.summaries) {
    const key = `${s.exam_term_id}:${s.class_id}`;
    countByTermClass.set(key, (countByTermClass.get(key) ?? 0) + 1);
  }

  const marksByTermStudent = new Map<string, ExamMark[]>();
  for (const m of input.marks) {
    const key = `${m.exam_term_id}:${m.student_id}`;
    const arr = marksByTermStudent.get(key) ?? [];
    arr.push(m);
    marksByTermStudent.set(key, arr);
  }

  return input.summaries.map((sum) => {
    const st = studentMap.get(sum.student_id);
    const fam = st ? familyMap.get(st.family_id) : undefined;
    const cls = classMap.get(sum.class_id);
    const sec = sum.section_id ? sectionMap.get(sum.section_id) : undefined;
    const term = termMap.get(sum.exam_term_id);
    const stMarks =
      marksByTermStudent.get(`${sum.exam_term_id}:${sum.student_id}`) ?? [];

    return {
      ...sum,
      total_marks: Number(sum.total_marks),
      obtained_marks: Number(sum.obtained_marks),
      percentage: Number(sum.percentage),
      attendance_percentage:
        sum.attendance_percentage !== null
          ? Number(sum.attendance_percentage)
          : null,
      studentName: st?.full_name ?? "Student",
      admissionNo: st?.admission_no ?? "—",
      fatherName: fam?.father_name ?? "—",
      className: cls?.name ?? "Class",
      sectionName: sec?.name ?? null,
      termName: term?.name ?? "Exam Term",
      isPublished: term?.is_published ?? false,
      totalClassStudents:
        countByTermClass.get(`${sum.exam_term_id}:${sum.class_id}`) ?? 1,
      subjectMarks: stMarks.map((m) => ({
        subjectId: m.subject_id,
        subjectName: subjectMap.get(m.subject_id)?.name ?? "Subject",
        maxMarks: Number(m.max_marks),
        obtainedMarks:
          m.obtained_marks !== null ? Number(m.obtained_marks) : null,
        isAbsent: m.is_absent,
        remarks: m.remarks,
      })),
    };
  });
}

export async function getTeacherWorkspaceData(
  ctx: AuthenticatedTenantContext
): Promise<TeacherWorkspaceData> {
  const supabase = await createSupabaseServerClient();
  const tenantId = ctx.tenant.id;

  const [
    classesRes,
    sectionsRes,
    subjectsRes,
    classSubjectsRes,
    yearsRes,
    studentsRes,
    familiesRes,
    sessionsRes,
    recordsRes,
    timetableRes,
    scalesRes,
    termsRes,
    dateSheetRes,
    marksRes,
    summariesRes,
    notifRes,
    teachers,
  ] = await Promise.all([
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
    supabase.from("class_subjects").select("*").eq("tenant_id", tenantId),
    supabase
      .from("academic_years")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("start_date", { ascending: false }),
    supabase
      .from("students")
      .select(
        "id, full_name, admission_no, roll_no, class_id, section_id, shift, family_id, status"
      )
      .eq("tenant_id", tenantId)
      .eq("status", "active")
      .order("full_name", { ascending: true }),
    supabase
      .from("families")
      .select("id, father_name, father_phone")
      .eq("tenant_id", tenantId),
    supabase
      .from("attendance_sessions")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("attendance_date", { ascending: false })
      .limit(50),
    supabase
      .from("attendance_records")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("attendance_date", { ascending: false })
      .limit(1000),
    supabase
      .from("timetable_slots")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("day_of_week", { ascending: true })
      .order("period_number", { ascending: true }),
    supabase
      .from("grading_scales")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: true }),
    supabase
      .from("exam_terms")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false }),
    supabase
      .from("exam_date_sheet_entries")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("exam_date", { ascending: true })
      .order("start_time", { ascending: true }),
    supabase.from("exam_marks").select("*").eq("tenant_id", tenantId),
    supabase
      .from("exam_result_summaries")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("class_position", { ascending: true }),
    supabase
      .from("notification_logs")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false })
      .limit(30),
    fetchTenantTeacherDisplayList(tenantId, {
      id: ctx.userId,
      fullName: ctx.profile.full_name,
    }),
  ]);

  const classes = (classesRes.data as SchoolClass[] | null) ?? [];
  const sections = (sectionsRes.data as SchoolSection[] | null) ?? [];
  const subjects = (subjectsRes.data as Subject[] | null) ?? [];
  const classSubjects = (classSubjectsRes.data as ClassSubject[] | null) ?? [];
  const years = (yearsRes.data as AcademicYear[] | null) ?? [];
  const rawStudents =
    (studentsRes.data as Array<
      Pick<
        Student,
        | "id"
        | "full_name"
        | "admission_no"
        | "roll_no"
        | "class_id"
        | "section_id"
        | "shift"
        | "family_id"
        | "status"
      >
    > | null) ?? [];
  const families =
    (familiesRes.data as Array<
      Pick<Family, "id" | "father_name" | "father_phone">
    > | null) ?? [];
  const attendanceSessions =
    (sessionsRes.data as AttendanceSession[] | null) ?? [];
  const attendanceRecords =
    (recordsRes.data as AttendanceRecord[] | null) ?? [];
  const rawSlots = (timetableRes.data as TimetableSlot[] | null) ?? [];
  const gradingScales = (scalesRes.data as GradingScale[] | null) ?? [];
  const examTerms = (termsRes.data as ExamTerm[] | null) ?? [];
  const rawDateSheet =
    (dateSheetRes.data as ExamDateSheetEntry[] | null) ?? [];
  const rawMarks = (marksRes.data as ExamMark[] | null) ?? [];
  const rawSummaries =
    (summariesRes.data as ExamResultSummary[] | null) ?? [];
  const notificationLogs =
    (notifRes.data as NotificationLog[] | null) ?? [];

  const classMap = new Map(classes.map((c) => [c.id, c]));
  const sectionMap = new Map(sections.map((s) => [s.id, s]));
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const familyMap = new Map(families.map((f) => [f.id, f]));
  const teacherMap = new Map(teachers.map((t) => [t.id, t.fullName]));

  const students = rawStudents.map((st) => {
    const fam = familyMap.get(st.family_id);
    return {
      ...st,
      className: classMap.get(st.class_id)?.name ?? "Class",
      sectionName: st.section_id
        ? sectionMap.get(st.section_id)?.name ?? null
        : null,
      fatherName: fam?.father_name ?? "—",
      fatherPhone: fam?.father_phone ?? "—",
    };
  });

  const timetableSlots: TimetableSlotJoinedRow[] = rawSlots.map((slot) => {
    const sub = subjectMap.get(slot.subject_id);
    return {
      ...slot,
      className: classMap.get(slot.class_id)?.name ?? "Class",
      sectionName: sectionMap.get(slot.section_id)?.name ?? "Section",
      subjectName: sub?.name ?? "Subject",
      subjectCode: sub?.code ?? null,
      teacherName: slot.teacher_user_id
        ? teacherMap.get(slot.teacher_user_id) ?? "Assigned Teacher"
        : null,
    };
  });

  const dateSheetEntries: DateSheetJoinedRow[] = rawDateSheet.map((entry) => ({
    ...entry,
    total_marks: Number(entry.total_marks),
    passing_marks: Number(entry.passing_marks),
    className: classMap.get(entry.class_id)?.name ?? "Class",
    subjectName: subjectMap.get(entry.subject_id)?.name ?? "Subject",
  }));

  const resultSummaries = buildJoinedResultSummaries({
    summaries: rawSummaries,
    students: rawStudents,
    families,
    classes,
    sections,
    subjects,
    terms: examTerms,
    marks: rawMarks,
  });

  const todayIso = new Date().toISOString().slice(0, 10);
  const todayRecords = attendanceRecords.filter(
    (r) => r.attendance_date === todayIso
  );

  return {
    classes,
    sections,
    subjects,
    classSubjects,
    years,
    teachers,
    students,
    attendanceSessions,
    attendanceRecords,
    timetableSlots,
    gradingScales,
    examTerms,
    dateSheetEntries,
    examMarks: rawMarks,
    resultSummaries,
    notificationLogs,
    metrics: {
      todaySessionsCount: attendanceSessions.filter(
        (s) => s.attendance_date === todayIso
      ).length,
      todayPresentCount: todayRecords.filter(
        (r) => r.status === "present" || r.status === "late"
      ).length,
      todayAbsentCount: todayRecords.filter((r) => r.status === "absent")
        .length,
      publishedTermsCount: examTerms.filter((t) => t.is_published).length,
    },
  };
}

export async function getParentAcademicsData(
  ctx: AuthenticatedTenantContext
): Promise<ParentAcademicsData> {
  const supabase = await createSupabaseServerClient();
  const tenantId = ctx.tenant.id;

  const [
    studentsRes,
    familiesRes,
    classesRes,
    sectionsRes,
    subjectsRes,
    attendanceRes,
    timetableRes,
    termsRes,
    dateSheetRes,
    marksRes,
    summariesRes,
    notificationsRes,
    teachers,
  ] = await Promise.all([
    supabase
      .from("students")
      .select("id, full_name, admission_no, class_id, section_id, shift, family_id")
      .eq("tenant_id", tenantId),
    supabase.from("families").select("id, father_name").eq("tenant_id", tenantId),
    supabase
      .from("classes")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("level_order", { ascending: true }),
    supabase.from("sections").select("*").eq("tenant_id", tenantId),
    supabase.from("subjects").select("*").eq("tenant_id", tenantId),
    supabase
      .from("attendance_records")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("attendance_date", { ascending: false })
      .limit(120),
    supabase
      .from("timetable_slots")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("day_of_week", { ascending: true })
      .order("period_number", { ascending: true }),
    supabase
      .from("exam_terms")
      .select("*")
      .eq("tenant_id", tenantId)
      .eq("is_published", true)
      .order("created_at", { ascending: false }),
    supabase
      .from("exam_date_sheet_entries")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("exam_date", { ascending: true }),
    supabase.from("exam_marks").select("*").eq("tenant_id", tenantId),
    supabase
      .from("exam_result_summaries")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("generated_at", { ascending: false }),
    supabase
      .from("notification_logs")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false })
      .limit(40),
    fetchTenantTeacherDisplayList(tenantId, {
      id: ctx.userId,
      fullName: "Class Teacher",
    }),
  ]);

  const rawStudents =
    (studentsRes.data as Array<
      Pick<
        Student,
        | "id"
        | "full_name"
        | "admission_no"
        | "class_id"
        | "section_id"
        | "shift"
        | "family_id"
      >
    > | null) ?? [];
  const families =
    (familiesRes.data as Array<Pick<Family, "id" | "father_name">> | null) ??
    [];
  const classes = (classesRes.data as SchoolClass[] | null) ?? [];
  const sections = (sectionsRes.data as SchoolSection[] | null) ?? [];
  const subjects = (subjectsRes.data as Subject[] | null) ?? [];
  const rawAttendance =
    (attendanceRes.data as AttendanceRecord[] | null) ?? [];
  const rawSlots = (timetableRes.data as TimetableSlot[] | null) ?? [];
  const examTerms = (termsRes.data as ExamTerm[] | null) ?? [];
  const rawDateSheet =
    (dateSheetRes.data as ExamDateSheetEntry[] | null) ?? [];
  const rawMarks = (marksRes.data as ExamMark[] | null) ?? [];
  const rawSummaries =
    (summariesRes.data as ExamResultSummary[] | null) ?? [];
  const rawNotifications =
    (notificationsRes.data as NotificationLog[] | null) ?? [];

  const classMap = new Map(classes.map((c) => [c.id, c]));
  const sectionMap = new Map(sections.map((s) => [s.id, s]));
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const studentMap = new Map(rawStudents.map((s) => [s.id, s]));
  const teacherMap = new Map(teachers.map((t) => [t.id, t.fullName]));

  const childClassIds = new Set(rawStudents.map((s) => s.class_id));

  const attendanceRecords = rawAttendance.map((rec) => {
    const st = studentMap.get(rec.student_id);
    return {
      ...rec,
      studentName: st?.full_name ?? "Student",
      className: st ? classMap.get(st.class_id)?.name ?? "Class" : "—",
    };
  });

  const presentDays = rawAttendance.filter((r) => r.status === "present").length;
  const lateDays = rawAttendance.filter((r) => r.status === "late").length;
  const absentDays = rawAttendance.filter((r) => r.status === "absent").length;
  const leaveDays = rawAttendance.filter((r) => r.status === "leave").length;
  const totalDays = rawAttendance.length;
  const percentage =
    totalDays > 0
      ? Math.round(((presentDays + lateDays) / totalDays) * 1000) / 10
      : null;

  const timetableSlots: TimetableSlotJoinedRow[] = rawSlots
    .filter((slot) => childClassIds.has(slot.class_id))
    .map((slot) => {
      const sub = subjectMap.get(slot.subject_id);
      return {
        ...slot,
        className: classMap.get(slot.class_id)?.name ?? "Class",
        sectionName: sectionMap.get(slot.section_id)?.name ?? "Section",
        subjectName: sub?.name ?? "Subject",
        subjectCode: sub?.code ?? null,
        teacherName: slot.teacher_user_id
          ? teacherMap.get(slot.teacher_user_id) ?? "Teacher"
          : null,
      };
    });

  const publishedTermIds = new Set(examTerms.map((t) => t.id));
  const dateSheetEntries: DateSheetJoinedRow[] = rawDateSheet
    .filter(
      (d) => childClassIds.has(d.class_id) && publishedTermIds.has(d.exam_term_id)
    )
    .map((d) => ({
      ...d,
      total_marks: Number(d.total_marks),
      passing_marks: Number(d.passing_marks),
      className: classMap.get(d.class_id)?.name ?? "Class",
      subjectName: subjectMap.get(d.subject_id)?.name ?? "Subject",
    }));

  const resultSummaries = buildJoinedResultSummaries({
    summaries: rawSummaries,
    students: rawStudents,
    families,
    classes,
    sections,
    subjects,
    terms: examTerms,
    marks: rawMarks,
  });

  return {
    students: rawStudents.map((s) => ({
      ...s,
      className: classMap.get(s.class_id)?.name ?? "Class",
      sectionName: s.section_id
        ? sectionMap.get(s.section_id)?.name ?? null
        : null,
    })),
    attendanceRecords,
    attendanceSummary: {
      totalDays,
      presentDays,
      absentDays,
      lateDays,
      leaveDays,
      percentage,
    },
    timetableSlots,
    examTerms,
    dateSheetEntries,
    resultSummaries,
    notificationLogs: rawNotifications.map((n) => ({
      ...n,
      studentName: n.student_id
        ? studentMap.get(n.student_id)?.full_name ?? n.recipient_name ?? "Student"
        : n.recipient_name ?? "Campus",
    })),
  };
}

export async function fetchResultCardPdfInputsBySummaries(input: {
  tenantId: string;
  school: {
    name: string;
    city: string;
    province: string;
    address: string | null;
    phone: string | null;
    primary_color: string;
  };
  summaries: ExamResultSummary[];
}): Promise<ResultCardPdfInput[]> {
  if (input.summaries.length === 0) return [];
  const supabase = await createSupabaseServerClient();

  const studentIds = Array.from(new Set(input.summaries.map((s) => s.student_id)));
  const termIds = Array.from(new Set(input.summaries.map((s) => s.exam_term_id)));
  const classIds = Array.from(new Set(input.summaries.map((s) => s.class_id)));

  const [
    studentsRes,
    classesRes,
    sectionsRes,
    subjectsRes,
    termsRes,
    yearsRes,
    marksRes,
  ] = await Promise.all([
    supabase
      .from("students")
      .select("id, full_name, admission_no, family_id")
      .eq("tenant_id", input.tenantId)
      .in("id", studentIds),
    supabase
      .from("classes")
      .select("id, name")
      .eq("tenant_id", input.tenantId)
      .in("id", classIds),
    supabase.from("sections").select("id, name").eq("tenant_id", input.tenantId),
    supabase.from("subjects").select("id, name").eq("tenant_id", input.tenantId),
    supabase
      .from("exam_terms")
      .select("id, name, academic_year_id")
      .eq("tenant_id", input.tenantId)
      .in("id", termIds),
    supabase.from("academic_years").select("id, name").eq("tenant_id", input.tenantId),
    supabase
      .from("exam_marks")
      .select("*")
      .eq("tenant_id", input.tenantId)
      .in("exam_term_id", termIds)
      .in("student_id", studentIds),
  ]);

  const students =
    (studentsRes.data as Array<
      Pick<Student, "id" | "full_name" | "admission_no" | "family_id">
    > | null) ?? [];
  const familyIds = Array.from(new Set(students.map((s) => s.family_id)));
  const { data: familiesData } =
    familyIds.length > 0
      ? await supabase
          .from("families")
          .select("id, father_name")
          .eq("tenant_id", input.tenantId)
          .in("id", familyIds)
      : { data: [] };

  const studentMap = new Map(students.map((s) => [s.id, s]));
  const familyMap = new Map(
    ((familiesData ?? []) as Array<Pick<Family, "id" | "father_name">>).map(
      (f) => [f.id, f]
    )
  );
  const classMap = new Map(
    ((classesRes.data ?? []) as Array<Pick<SchoolClass, "id" | "name">>).map(
      (c) => [c.id, c.name]
    )
  );
  const sectionMap = new Map(
    ((sectionsRes.data ?? []) as Array<Pick<SchoolSection, "id" | "name">>).map(
      (s) => [s.id, s.name]
    )
  );
  const subjectMap = new Map(
    ((subjectsRes.data ?? []) as Array<Pick<Subject, "id" | "name">>).map((s) => [
      s.id,
      s.name,
    ])
  );
  const yearMap = new Map(
    ((yearsRes.data ?? []) as Array<Pick<AcademicYear, "id" | "name">>).map(
      (y) => [y.id, y.name]
    )
  );
  const termMap = new Map(
    (
      (termsRes.data ?? []) as Array<
        Pick<ExamTerm, "id" | "name" | "academic_year_id">
      >
    ).map((t) => [t.id, t])
  );

  const marks = (marksRes.data as ExamMark[] | null) ?? [];

  return input.summaries.map((sum) => {
    const st = studentMap.get(sum.student_id);
    const fam = st ? familyMap.get(st.family_id) : undefined;
    const term = termMap.get(sum.exam_term_id);
    const stMarks = marks.filter(
      (m) => m.exam_term_id === sum.exam_term_id && m.student_id === sum.student_id
    );

    return {
      schoolName: input.school.name,
      schoolCity: input.school.city,
      schoolProvince: input.school.province,
      schoolAddress: input.school.address,
      schoolPhone: input.school.phone,
      schoolPrimaryColor: input.school.primary_color,
      termName: term?.name ?? "Examination",
      academicYearName: term?.academic_year_id
        ? yearMap.get(term.academic_year_id) ?? "Session"
        : "Session",
      studentName: st?.full_name ?? "Student",
      admissionNo: st?.admission_no ?? "—",
      fatherName: fam?.father_name ?? "—",
      className: classMap.get(sum.class_id) ?? "Class",
      sectionName: sum.section_id ? sectionMap.get(sum.section_id) ?? null : null,
      totalMarks: Number(sum.total_marks),
      obtainedMarks: Number(sum.obtained_marks),
      percentage: Number(sum.percentage),
      grade: sum.grade,
      classPosition: sum.class_position,
      totalClassStudents: input.summaries.length,
      attendancePercentage:
        sum.attendance_percentage !== null
          ? Number(sum.attendance_percentage)
          : null,
      teacherNarrativeRemarks: sum.teacher_narrative_remarks,
      subjects: stMarks.map((m) => ({
        subjectName: subjectMap.get(m.subject_id) ?? "Subject",
        maxMarks: Number(m.max_marks),
        obtainedMarks:
          m.obtained_marks !== null ? Number(m.obtained_marks) : null,
        isAbsent: m.is_absent,
        remarks: m.remarks,
      })),
    };
  });
}

