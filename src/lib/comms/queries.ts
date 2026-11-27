import "server-only";
import type { AuthenticatedTenantContext } from "@/lib/auth/dal";
import { toSafeWhatsAppView } from "@/lib/comms/templates-server";
import {
  buildCsvDocument,
  getAuditActionCategory,
  isBirthdayOnMonthDay,
  REPORT_EXPORT_META,
  type ReportExportType,
} from "@/lib/comms/schemas";
import { getCommsProviderEnv, hasServiceRoleEnv } from "@/lib/env";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "@/lib/supabase/server";
import type {
  AttendanceRecord,
  AuditLog,
  CreditAllocation,
  ExamResultSummary,
  ExamTerm,
  Family,
  FeePayment,
  FeeVoucher,
  NotificationLog,
  NotificationTemplate,
  SchoolClass,
  SchoolSection,
  Student,
  TenantWhatsAppConfig,
  TenantWhatsAppSafeView,
} from "@/types/database";

export interface NotificationLogJoinedRow extends NotificationLog {
  studentName: string | null;
  admissionNo: string | null;
}

export interface AuditLogJoinedRow extends AuditLog {
  actorName: string;
  actorEmail: string | null;
  category: string;
  tenantName?: string;
  tenantSlug?: string;
}

export interface CommunicationsWorkspaceData {
  templates: NotificationTemplate[];
  logs: NotificationLogJoinedRow[];
  recentCredits: CreditAllocation[];
  classes: SchoolClass[];
  sections: SchoolSection[];
  defaulterPreview: {
    overdueCount: number;
    openCount: number;
    totalDuePkr: number;
  };
  birthdayTodayCount: number;
  birthdayStudentNames: string[];
  stats: {
    queuedCount: number;
    sentOrDeliveredCount: number;
    failedCount: number;
  };
  providerStatus: {
    smsConfigured: boolean;
    whatsappConfigured: boolean;
    smsSenderMask: string;
  };
  whatsappConfig: TenantWhatsAppSafeView;
}

export interface ReportsAndAuditData {
  summary: {
    totalActiveStudents: number;
    totalFamilies: number;
    totalStaff: number;
    billedPkr: number;
    collectedPkr: number;
    pendingPkr: number;
    collectionRatePercent: number | null;
    overdueVouchersCount: number;
    attendanceRatePercent: number | null;
    totalAttendanceRecords: number;
    publishedTermsCount: number;
    resultSummariesCount: number;
    averageExamPercentage: number | null;
    queuedAlertsCount: number;
    deliveredAlertsCount: number;
    failedAlertsCount: number;
    smsCreditsBalance: number;
    whatsappCreditsBalance: number;
  };
  classBreakdown: Array<{
    classId: string;
    className: string;
    levelOrder: number;
    activeStudents: number;
    pendingFeePkr: number;
    attendanceRatePercent: number | null;
  }>;
  auditLogs: AuditLogJoinedRow[];
}

async function resolveActorProfileMap(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  actorIds: string[]
): Promise<Map<string, { fullName: string; email: string | null }>> {
  const uniqueIds = Array.from(new Set(actorIds.filter(Boolean)));
  const map = new Map<string, { fullName: string; email: string | null }>();
  if (uniqueIds.length === 0) return map;

  const client = hasServiceRoleEnv() ? createSupabaseAdminClient() : supabase;
  const { data } = await client
    .from("profiles")
    .select("id, full_name, email")
    .in("id", uniqueIds);

  for (const row of (data as Array<{
    id: string;
    full_name: string;
    email: string | null;
  }> | null) ?? []) {
    map.set(row.id, { fullName: row.full_name, email: row.email });
  }
  return map;
}

export async function getCommunicationsWorkspaceData(
  ctx: AuthenticatedTenantContext
): Promise<CommunicationsWorkspaceData> {
  const supabase = await createSupabaseServerClient();
  const tenantId = ctx.tenant.id;
  const todayIso = new Date().toISOString().slice(0, 10);

  const [
    templatesRes,
    logsRes,
    creditsRes,
    classesRes,
    sectionsRes,
    studentsRes,
    vouchersRes,
    whatsappRes,
  ] = await Promise.all([
    supabase
      .from("notification_templates")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("event_type", { ascending: true })
      .order("channel", { ascending: true }),
    supabase
      .from("notification_logs")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false })
      .limit(120),
    supabase
      .from("credit_allocations")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("classes")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("level_order", { ascending: true }),
    supabase
      .from("sections")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("name", { ascending: true }),
    supabase
      .from("students")
      .select("id, full_name, admission_no, date_of_birth, status")
      .eq("tenant_id", tenantId),
    supabase
      .from("fee_vouchers")
      .select("id, status, due_date, total_payable_pkr, paid_amount_pkr")
      .eq("tenant_id", tenantId)
      .in("status", ["unpaid", "partial", "overdue"]),
    supabase
      .from("tenant_whatsapp_configs")
      .select("*")
      .eq("tenant_id", tenantId)
      .maybeSingle(),
  ]);

  const templates = (templatesRes.data as NotificationTemplate[] | null) ?? [];
  const rawLogs = (logsRes.data as NotificationLog[] | null) ?? [];
  const recentCredits = (creditsRes.data as CreditAllocation[] | null) ?? [];
  const classes = (classesRes.data as SchoolClass[] | null) ?? [];
  const sections = (sectionsRes.data as SchoolSection[] | null) ?? [];
  const rawStudents =
    (studentsRes.data as Array<
      Pick<Student, "id" | "full_name" | "admission_no" | "date_of_birth" | "status">
    > | null) ?? [];
  const openVouchers =
    (vouchersRes.data as Array<
      Pick<
        FeeVoucher,
        "id" | "status" | "due_date" | "total_payable_pkr" | "paid_amount_pkr"
      >
    > | null) ?? [];

  const studentMap = new Map(rawStudents.map((s) => [s.id, s]));
  const logs: NotificationLogJoinedRow[] = rawLogs.map((row) => {
    const st = row.student_id ? studentMap.get(row.student_id) : undefined;
    return {
      ...row,
      studentName: st?.full_name ?? row.recipient_name,
      admissionNo: st?.admission_no ?? null,
    };
  });

  const overdueVouchers = openVouchers.filter(
    (v) => v.status === "overdue" || v.due_date < todayIso
  );
  const totalDuePkr = openVouchers.reduce(
    (sum, v) =>
      sum + Math.max(0, Number(v.total_payable_pkr) - Number(v.paid_amount_pkr)),
    0
  );

  const birthdayStudents = rawStudents.filter(
    (s) =>
      s.status === "active" && isBirthdayOnMonthDay(s.date_of_birth, todayIso)
  );

  const env = getCommsProviderEnv();

  return {
    templates,
    logs,
    recentCredits,
    classes,
    sections,
    defaulterPreview: {
      overdueCount: overdueVouchers.length,
      openCount: openVouchers.length,
      totalDuePkr: Math.round(totalDuePkr),
    },
    birthdayTodayCount: birthdayStudents.length,
    birthdayStudentNames: birthdayStudents.map((s) => s.full_name),
    stats: {
      queuedCount: rawLogs.filter((l) => l.status === "queued").length,
      sentOrDeliveredCount: rawLogs.filter(
        (l) => l.status === "sent" || l.status === "delivered"
      ).length,
      failedCount: rawLogs.filter((l) => l.status === "failed").length,
    },
    providerStatus: {
      smsConfigured: env.smsConfigured,
      whatsappConfigured: env.whatsappConfigured,
      smsSenderMask: env.smsSenderMask,
    },
    whatsappConfig: toSafeWhatsAppView(
      (whatsappRes.data as TenantWhatsAppConfig | null) ?? null,
      ctx.tenant.phone
    ),
  };
}

export async function getReportsAndAuditData(
  ctx: AuthenticatedTenantContext
): Promise<ReportsAndAuditData> {
  const supabase = await createSupabaseServerClient();
  const tenantId = ctx.tenant.id;
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  const [
    classesRes,
    studentsRes,
    familiesRes,
    staffRes,
    vouchersRes,
    attendanceRes,
    termsRes,
    summariesRes,
    logsRes,
    auditRes,
  ] = await Promise.all([
    supabase
      .from("classes")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("level_order", { ascending: true }),
    supabase
      .from("students")
      .select("id, class_id, status")
      .eq("tenant_id", tenantId),
    supabase
      .from("families")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId),
    supabase
      .from("tenant_memberships")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .eq("is_active", true)
      .in("role", ["school_admin", "accountant", "teacher"]),
    supabase
      .from("fee_vouchers")
      .select(
        "id, student_id, status, due_date, total_payable_pkr, paid_amount_pkr"
      )
      .eq("tenant_id", tenantId)
      .neq("status", "cancelled"),
    supabase
      .from("attendance_records")
      .select("student_id, status, attendance_date")
      .eq("tenant_id", tenantId)
      .gte("attendance_date", thirtyDaysAgo),
    supabase
      .from("exam_terms")
      .select("id, is_published")
      .eq("tenant_id", tenantId),
    supabase
      .from("exam_result_summaries")
      .select("id, percentage")
      .eq("tenant_id", tenantId),
    supabase
      .from("notification_logs")
      .select("id, status")
      .eq("tenant_id", tenantId),
    supabase
      .from("audit_logs")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false })
      .limit(150),
  ]);

  const classes = (classesRes.data as SchoolClass[] | null) ?? [];
  const students =
    (studentsRes.data as Array<Pick<Student, "id" | "class_id" | "status">> | null) ??
    [];
  const vouchers =
    (vouchersRes.data as Array<
      Pick<
        FeeVoucher,
        | "id"
        | "student_id"
        | "status"
        | "due_date"
        | "total_payable_pkr"
        | "paid_amount_pkr"
      >
    > | null) ?? [];
  const attendance =
    (attendanceRes.data as Array<
      Pick<AttendanceRecord, "student_id" | "status" | "attendance_date">
    > | null) ?? [];
  const terms =
    (termsRes.data as Array<Pick<ExamTerm, "id" | "is_published">> | null) ?? [];
  const summaries =
    (summariesRes.data as Array<
      Pick<ExamResultSummary, "id" | "percentage">
    > | null) ?? [];
  const logs =
    (logsRes.data as Array<Pick<NotificationLog, "id" | "status">> | null) ??
    [];
  const rawAudit = (auditRes.data as AuditLog[] | null) ?? [];

  const actorMap = await resolveActorProfileMap(
    supabase,
    rawAudit.map((a) => a.actor_user_id ?? "")
  );

  const studentClassMap = new Map(students.map((s) => [s.id, s.class_id]));

  const billedPkr = vouchers.reduce(
    (sum, v) => sum + Number(v.total_payable_pkr),
    0
  );
  const collectedPkr = vouchers.reduce(
    (sum, v) => sum + Number(v.paid_amount_pkr),
    0
  );
  const pendingPkr = Math.max(0, billedPkr - collectedPkr);
  const todayIso = new Date().toISOString().slice(0, 10);

  const presentOrLate = attendance.filter(
    (a) => a.status === "present" || a.status === "late"
  ).length;

  const classBreakdown = classes.map((cls) => {
    const classStudents = students.filter(
      (s) => s.class_id === cls.id && s.status === "active"
    );
    const classPending = vouchers
      .filter((v) => studentClassMap.get(v.student_id) === cls.id)
      .reduce(
        (sum, v) =>
          sum +
          Math.max(0, Number(v.total_payable_pkr) - Number(v.paid_amount_pkr)),
        0
      );
    const classAtt = attendance.filter(
      (a) => studentClassMap.get(a.student_id) === cls.id
    );
    const classAttGood = classAtt.filter(
      (a) => a.status === "present" || a.status === "late"
    ).length;

    return {
      classId: cls.id,
      className: cls.name,
      levelOrder: cls.level_order,
      activeStudents: classStudents.length,
      pendingFeePkr: Math.round(classPending),
      attendanceRatePercent:
        classAtt.length > 0
          ? Math.round((classAttGood / classAtt.length) * 1000) / 10
          : null,
    };
  });

  const avgExam =
    summaries.length > 0
      ? Math.round(
          (summaries.reduce((s, r) => s + Number(r.percentage), 0) /
            summaries.length) *
            10
        ) / 10
      : null;

  return {
    summary: {
      totalActiveStudents: students.filter((s) => s.status === "active").length,
      totalFamilies: familiesRes.count ?? 0,
      totalStaff: staffRes.count ?? 0,
      billedPkr: Math.round(billedPkr),
      collectedPkr: Math.round(collectedPkr),
      pendingPkr: Math.round(pendingPkr),
      collectionRatePercent:
        billedPkr > 0 ? Math.round((collectedPkr / billedPkr) * 1000) / 10 : null,
      overdueVouchersCount: vouchers.filter(
        (v) =>
          v.status === "overdue" ||
          ((v.status === "unpaid" || v.status === "partial") &&
            v.due_date < todayIso)
      ).length,
      attendanceRatePercent:
        attendance.length > 0
          ? Math.round((presentOrLate / attendance.length) * 1000) / 10
          : null,
      totalAttendanceRecords: attendance.length,
      publishedTermsCount: terms.filter((t) => t.is_published).length,
      resultSummariesCount: summaries.length,
      averageExamPercentage: avgExam,
      queuedAlertsCount: logs.filter((l) => l.status === "queued").length,
      deliveredAlertsCount: logs.filter(
        (l) => l.status === "sent" || l.status === "delivered"
      ).length,
      failedAlertsCount: logs.filter((l) => l.status === "failed").length,
      smsCreditsBalance: ctx.tenant.sms_credits_balance,
      whatsappCreditsBalance: ctx.tenant.whatsapp_credits_balance,
    },
    classBreakdown,
    auditLogs: rawAudit.map((row) => {
      const actor = row.actor_user_id
        ? actorMap.get(row.actor_user_id)
        : undefined;
      return {
        ...row,
        actorName: actor?.fullName ?? (row.actor_user_id ? "Campus User" : "System"),
        actorEmail: actor?.email ?? null,
        category: getAuditActionCategory(row.action),
      };
    }),
  };
}

export async function getReportCsvPayload(
  ctx: AuthenticatedTenantContext,
  reportType: ReportExportType
): Promise<{ csv: string; filename: string }> {
  const supabase = await createSupabaseServerClient();
  const tenantId = ctx.tenant.id;
  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = `${ctx.tenant.slug}-${REPORT_EXPORT_META[reportType].filenamePrefix}-${dateStamp}.csv`;

  const [classesRes, sectionsRes, studentsRes, familiesRes] = await Promise.all([
    supabase.from("classes").select("id, name").eq("tenant_id", tenantId),
    supabase.from("sections").select("id, name").eq("tenant_id", tenantId),
    supabase
      .from("students")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("admission_no", { ascending: true }),
    supabase
      .from("families")
      .select("id, family_code, father_name, father_cnic, father_phone, sibling_discount_percent")
      .eq("tenant_id", tenantId),
  ]);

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
  const students = (studentsRes.data as Student[] | null) ?? [];
  const studentMap = new Map(students.map((s) => [s.id, s]));
  const familyMap = new Map(
    (
      (familiesRes.data ?? []) as Array<
        Pick<
          Family,
          | "id"
          | "family_code"
          | "father_name"
          | "father_cnic"
          | "father_phone"
          | "sibling_discount_percent"
        >
      >
    ).map((f) => [f.id, f])
  );

  if (reportType === "students_roster") {
    const rows = students.map((st) => {
      const fam = familyMap.get(st.family_id);
      return [
        st.admission_no,
        st.roll_no ?? "",
        st.full_name,
        classMap.get(st.class_id) ?? "",
        st.section_id ? sectionMap.get(st.section_id) ?? "" : "",
        st.shift,
        st.status,
        st.date_of_birth ?? "",
        fam?.father_name ?? "",
        fam?.father_phone ?? "",
        fam?.father_cnic ?? "",
        fam?.family_code ?? "",
        fam?.sibling_discount_percent ?? 0,
        st.admission_date,
      ];
    });
    return {
      filename,
      csv: buildCsvDocument(
        [
          "Admission No",
          "Roll No",
          "Student Name",
          "Class",
          "Section",
          "Shift",
          "Status",
          "Date of Birth",
          "Father Name",
          "Father Mobile",
          "Father CNIC",
          "Family Code",
          "Kinship Discount %",
          "Admission Date",
        ],
        rows
      ),
    };
  }

  if (reportType === "fee_defaulters") {
    const { data: vouchersData } = await supabase
      .from("fee_vouchers")
      .select("*")
      .eq("tenant_id", tenantId)
      .in("status", ["unpaid", "partial", "overdue"])
      .order("due_date", { ascending: true });

    const vouchers = (vouchersData as FeeVoucher[] | null) ?? [];
    const rows = vouchers.map((v) => {
      const st = studentMap.get(v.student_id);
      const fam = familyMap.get(v.family_id);
      const due = Math.max(
        0,
        Number(v.total_payable_pkr) - Number(v.paid_amount_pkr)
      );
      return [
        v.challan_no,
        v.billing_month,
        v.due_date,
        v.status,
        st?.admission_no ?? "",
        st?.full_name ?? "",
        st ? classMap.get(st.class_id) ?? "" : "",
        fam?.father_name ?? "",
        fam?.father_phone ?? "",
        Number(v.total_payable_pkr),
        Number(v.paid_amount_pkr),
        due,
      ];
    });

    return {
      filename,
      csv: buildCsvDocument(
        [
          "Challan No",
          "Billing Month",
          "Due Date",
          "Status",
          "Admission No",
          "Student Name",
          "Class",
          "Father Name",
          "Father Mobile",
          "Total Payable PKR",
          "Paid PKR",
          "Remaining Balance PKR",
        ],
        rows
      ),
    };
  }

  if (reportType === "fee_collections") {
    const [payRes, vRes] = await Promise.all([
      supabase
        .from("fee_payments")
        .select("*")
        .eq("tenant_id", tenantId)
        .eq("status", "verified")
        .order("paid_at", { ascending: false }),
      supabase
        .from("fee_vouchers")
        .select("id, challan_no")
        .eq("tenant_id", tenantId),
    ]);
    const voucherNoMap = new Map(
      ((vRes.data ?? []) as Array<Pick<FeeVoucher, "id" | "challan_no">>).map(
        (v) => [v.id, v.challan_no]
      )
    );
    const payments = (payRes.data as FeePayment[] | null) ?? [];
    const rows = payments.map((p) => {
      const st = studentMap.get(p.student_id);
      return [
        p.receipt_no,
        voucherNoMap.get(p.voucher_id) ?? "",
        st?.admission_no ?? "",
        st?.full_name ?? "",
        st ? classMap.get(st.class_id) ?? "" : "",
        p.payment_method,
        Number(p.amount_pkr),
        p.gateway_txn_ref ?? "",
        p.paid_at,
      ];
    });
    return {
      filename,
      csv: buildCsvDocument(
        [
          "Receipt No",
          "Challan No",
          "Admission No",
          "Student Name",
          "Class",
          "Payment Method",
          "Amount PKR",
          "Reference / TID",
          "Paid At",
        ],
        rows
      ),
    };
  }

  if (reportType === "attendance_summary") {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const { data: attData } = await supabase
      .from("attendance_records")
      .select("student_id, status")
      .eq("tenant_id", tenantId)
      .gte("attendance_date", thirtyDaysAgo);

    const grouped = new Map<
      string,
      { present: number; absent: number; late: number; leave: number }
    >();
    for (const rec of (attData as Array<
      Pick<AttendanceRecord, "student_id" | "status">
    > | null) ?? []) {
      const stats = grouped.get(rec.student_id) ?? {
        present: 0,
        absent: 0,
        late: 0,
        leave: 0,
      };
      stats[rec.status] += 1;
      grouped.set(rec.student_id, stats);
    }

    const rows = students
      .filter((s) => s.status === "active")
      .map((st) => {
        const stats = grouped.get(st.id) ?? {
          present: 0,
          absent: 0,
          late: 0,
          leave: 0,
        };
        const total =
          stats.present + stats.absent + stats.late + stats.leave;
        const pct =
          total > 0
            ? Math.round(((stats.present + stats.late) / total) * 1000) / 10
            : "";
        return [
          st.admission_no,
          st.full_name,
          classMap.get(st.class_id) ?? "",
          st.shift,
          stats.present,
          stats.absent,
          stats.late,
          stats.leave,
          total,
          pct,
        ];
      });

    return {
      filename,
      csv: buildCsvDocument(
        [
          "Admission No",
          "Student Name",
          "Class",
          "Shift",
          "Present",
          "Absent",
          "Late",
          "Leave",
          "Marked Days (30d)",
          "Attendance %",
        ],
        rows
      ),
    };
  }

  if (reportType === "notification_logs") {
    const { data: logsData } = await supabase
      .from("notification_logs")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false })
      .limit(500);

    const logs = (logsData as NotificationLog[] | null) ?? [];
    const rows = logs.map((l) => [
      l.created_at,
      l.event_type,
      l.channel,
      l.status,
      l.recipient_name ?? "",
      l.recipient_phone,
      l.credits_used,
      l.provider_message_id ?? "",
      l.error_message ?? "",
      l.rendered_body,
    ]);

    return {
      filename,
      csv: buildCsvDocument(
        [
          "Created At",
          "Event",
          "Channel",
          "Status",
          "Recipient Name",
          "Recipient Mobile",
          "Credits Used",
          "Provider Message ID",
          "Error",
          "Rendered Message",
        ],
        rows
      ),
    };
  }

  // audit_trail
  const { data: auditData } = await supabase
    .from("audit_logs")
    .select("*")
    .eq("tenant_id", tenantId)
    .order("created_at", { ascending: false })
    .limit(500);

  const audits = (auditData as AuditLog[] | null) ?? [];
  const actorMap = await resolveActorProfileMap(
    supabase,
    audits.map((a) => a.actor_user_id ?? "")
  );

  const rows = audits.map((a) => {
    const actor = a.actor_user_id ? actorMap.get(a.actor_user_id) : undefined;
    return [
      a.created_at,
      a.action,
      getAuditActionCategory(a.action),
      a.entity_type,
      a.entity_id ?? "",
      actor?.fullName ?? (a.actor_user_id ? "Campus User" : "System"),
      actor?.email ?? "",
      JSON.stringify(a.details ?? {}),
    ];
  });

  return {
    filename,
    csv: buildCsvDocument(
      [
        "Timestamp",
        "Action",
        "Category",
        "Entity Type",
        "Entity ID",
        "Actor Name",
        "Actor Email",
        "Details JSON",
      ],
      rows
    ),
  };
}

export async function getSuperAdminAuditLogsData(): Promise<AuditLogJoinedRow[]> {
  if (!hasServiceRoleEnv()) return [];
  const admin = createSupabaseAdminClient();

  const { data: rowsData } = await admin
    .from("audit_logs")
    .select("*, tenants(name, slug)")
    .order("created_at", { ascending: false })
    .limit(80);

  const rows =
    (rowsData as Array<
      AuditLog & { tenants?: { name: string; slug: string } | null }
    > | null) ?? [];

  const actorIds = Array.from(
    new Set(rows.map((r) => r.actor_user_id).filter((id): id is string => Boolean(id)))
  );
  const { data: profData } =
    actorIds.length > 0
      ? await admin.from("profiles").select("id, full_name, email").in("id", actorIds)
      : { data: [] };

  const actorMap = new Map(
    ((profData ?? []) as Array<{ id: string; full_name: string; email: string | null }>).map(
      (p) => [p.id, { fullName: p.full_name, email: p.email }]
    )
  );

  return rows.map((row) => {
    const actor = row.actor_user_id ? actorMap.get(row.actor_user_id) : undefined;
    return {
      ...row,
      actorName: actor?.fullName ?? (row.actor_user_id ? "Platform User" : "System"),
      actorEmail: actor?.email ?? null,
      category: getAuditActionCategory(row.action),
      tenantName: row.tenants?.name ?? "Platform",
      tenantSlug: row.tenants?.slug ?? undefined,
    };
  });
}

