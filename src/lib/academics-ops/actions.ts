"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import * as z from "zod";
import { buildAbsentAlertLogInserts } from "@/lib/academics-ops/absent-alerts";
import {
  computeStudentTermResults,
  DateSheetEntrySchema,
  DEFAULT_PAKISTANI_GRADING_RULES,
  ExamTermSchema,
  MarkAttendanceBatchSchema,
  normalizeHhMm,
  SaveClassSubjectMarksSchema,
  TimetableSlotSchema,
  UpdateStudentNarrativeSchema,
} from "@/lib/academics-ops/schemas";
import { requireTenantSession } from "@/lib/auth/dal";
import { DEFAULT_QR_ABSENT_TEMPLATE } from "@/lib/comms/schemas";
import {
  autoDispatchInsertedLogsIfEnabled,
  dispatchNotificationBatchRows,
  loadTenantTemplateMap,
  loadTenantWhatsAppRuntimeConfig,
  resolveRenderedTemplate,
  shouldAutoDispatchWhatsApp,
} from "@/lib/comms/templates-server";
import { getTenantWhatsAppSessionStatus } from "@/lib/comms/whatsapp-gateway";
import { hasServiceRoleEnv } from "@/lib/env";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "@/lib/supabase/server";
import type {
  AttendanceRecord,
  ExamDateSheetEntry,
  ExamMark,
  ExamResultSummary,
  ExamTerm,
  Family,
  GradingRule,
  GradingScale,
  NotificationLog,
  SchoolClass,
  Student,
} from "@/types/database";

export interface AcademicsOpsActionState {
  success?: boolean;
  message?: string;
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
}

function revalidateAcademicsOpsPaths(slug: string) {
  const base = `/tenant/${slug}`;
  revalidatePath(base, "layout");
  revalidatePath(`${base}/admin`);
  revalidatePath(`${base}/teacher`);
  revalidatePath(`${base}/teacher/timetable`);
  revalidatePath(`${base}/teacher/exams`);
  revalidatePath(`${base}/parent`);
}

function failValidation(error: z.ZodError): AcademicsOpsActionState {
  return {
    error: "Please fix the highlighted fields.",
    fieldErrors: z.flattenError(error).fieldErrors,
  };
}

function isUniqueViolation(error: { code?: string | null; message?: string }) {
  return (
    error.code === "23505" ||
    Boolean(error.message?.toLowerCase().includes("duplicate key value"))
  );
}

async function syncExamResultSummariesForClass(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  tenantId: string,
  examTermId: string,
  classId: string
): Promise<{ count: number; error?: string }> {
  const [
    termRes,
    scalesRes,
    studentsRes,
    marksRes,
    dateSheetRes,
    attendanceRes,
    existingSummariesRes,
  ] = await Promise.all([
    supabase
      .from("exam_terms")
      .select("id, grading_scale_id")
      .eq("tenant_id", tenantId)
      .eq("id", examTermId)
      .maybeSingle(),
    supabase.from("grading_scales").select("*").eq("tenant_id", tenantId),
    supabase
      .from("students")
      .select("id, section_id")
      .eq("tenant_id", tenantId)
      .eq("class_id", classId)
      .eq("status", "active"),
    supabase
      .from("exam_marks")
      .select("*")
      .eq("tenant_id", tenantId)
      .eq("exam_term_id", examTermId)
      .eq("class_id", classId),
    supabase
      .from("exam_date_sheet_entries")
      .select("subject_id, total_marks")
      .eq("tenant_id", tenantId)
      .eq("exam_term_id", examTermId)
      .eq("class_id", classId),
    supabase
      .from("attendance_records")
      .select("student_id, status")
      .eq("tenant_id", tenantId),
    supabase
      .from("exam_result_summaries")
      .select("student_id, teacher_narrative_remarks")
      .eq("tenant_id", tenantId)
      .eq("exam_term_id", examTermId)
      .eq("class_id", classId),
  ]);

  const students =
    (studentsRes.data as Array<{ id: string; section_id: string | null }> | null) ??
    [];
  if (students.length === 0) {
    return { count: 0 };
  }

  const scales = (scalesRes.data as GradingScale[] | null) ?? [];
  const chosenScale =
    scales.find((s) => s.id === (termRes.data as ExamTerm | null)?.grading_scale_id) ??
    scales.find((s) => s.is_default) ??
    scales[0];
  const rules: GradingRule[] =
    chosenScale && Array.isArray(chosenScale.rules) && chosenScale.rules.length > 0
      ? chosenScale.rules
      : DEFAULT_PAKISTANI_GRADING_RULES;

  const existingRemarkMap = new Map(
    (
      (existingSummariesRes.data as Array<
        Pick<ExamResultSummary, "student_id" | "teacher_narrative_remarks">
      > | null) ?? []
    ).map((r) => [r.student_id, r.teacher_narrative_remarks])
  );

  const computed = computeStudentTermResults({
    students,
    marks: (marksRes.data as ExamMark[] | null) ?? [],
    dateSheetEntries:
      (dateSheetRes.data as Array<
        Pick<ExamDateSheetEntry, "subject_id" | "total_marks">
      > | null) ?? [],
    attendanceRecords:
      (attendanceRes.data as Array<
        Pick<AttendanceRecord, "student_id" | "status">
      > | null) ?? [],
    gradingRules: rules,
  });

  const payload = computed.map((row) => ({
    tenant_id: tenantId,
    exam_term_id: examTermId,
    student_id: row.studentId,
    class_id: classId,
    section_id: row.sectionId,
    total_marks: row.totalMarks,
    obtained_marks: row.obtainedMarks,
    percentage: row.percentage,
    grade: row.grade,
    class_position: row.classPosition,
    attendance_percentage: row.attendancePercentage,
    teacher_narrative_remarks: existingRemarkMap.get(row.studentId) ?? null,
    generated_at: new Date().toISOString(),
  }));

  const { error } = await supabase
    .from("exam_result_summaries")
    .upsert(payload, { onConflict: "tenant_id,exam_term_id,student_id" });

  if (error) {
    return { count: 0, error: error.message };
  }

  return { count: payload.length };
}

export async function submitClassAttendanceAction(
  slug: string,
  _prev: AcademicsOpsActionState,
  formData: FormData
): Promise<AcademicsOpsActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["teacher", "school_admin"],
    nextPath: "/teacher",
  });

  let rawEntries: unknown = [];
  try {
    rawEntries = JSON.parse(String(formData.get("entriesJson") ?? "[]"));
  } catch {
    return { error: "Invalid attendance payload." };
  }

  const parsed = MarkAttendanceBatchSchema.safeParse({
    classId: formData.get("classId"),
    sectionId: formData.get("sectionId"),
    shift: formData.get("shift"),
    attendanceDate: formData.get("attendanceDate"),
    academicYearId:
      String(formData.get("academicYearId") ?? "").trim() || undefined,
    queueAbsentAlerts: formData.get("queueAbsentAlerts") === "on",
    alertChannel: formData.get("alertChannel") || "whatsapp",
    entries: rawEntries,
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const supabase = await createSupabaseServerClient();
  const [secRes, clsRes] = await Promise.all([
    supabase
      .from("sections")
      .select("id, class_id, name")
      .eq("tenant_id", ctx.tenant.id)
      .eq("id", parsed.data.sectionId)
      .maybeSingle(),
    supabase
      .from("classes")
      .select("id, name")
      .eq("tenant_id", ctx.tenant.id)
      .eq("id", parsed.data.classId)
      .maybeSingle(),
  ]);

  if (!secRes.data || !clsRes.data || secRes.data.class_id !== clsRes.data.id) {
    return { error: "Selected class or section does not match this campus." };
  }
  const classNameLabel = (clsRes.data as Pick<SchoolClass, "name">).name;
  const sectionNameLabel = String(secRes.data.name);

  const { data: sessionRow, error: sessErr } = await supabase
    .from("attendance_sessions")
    .upsert(
      {
        tenant_id: ctx.tenant.id,
        academic_year_id: parsed.data.academicYearId || null,
        class_id: parsed.data.classId,
        section_id: parsed.data.sectionId,
        shift: parsed.data.shift,
        attendance_date: parsed.data.attendanceDate,
        marked_by: ctx.userId,
        submitted_at: new Date().toISOString(),
      },
      { onConflict: "tenant_id,class_id,section_id,shift,attendance_date" }
    )
    .select("id")
    .single();

  if (sessErr || !sessionRow) {
    return { error: sessErr?.message || "Failed to save attendance session." };
  }

  const studentIds = parsed.data.entries.map((e) => e.studentId);
  const [existingRecordsRes, studentsRes] = await Promise.all([
    supabase
      .from("attendance_records")
      .select("student_id, parent_notified_at")
      .eq("tenant_id", ctx.tenant.id)
      .eq("attendance_date", parsed.data.attendanceDate)
      .eq("shift", parsed.data.shift)
      .in("student_id", studentIds),
    supabase
      .from("students")
      .select("id, full_name, family_id")
      .eq("tenant_id", ctx.tenant.id)
      .in("id", studentIds),
  ]);

  const existingNotifiedMap = new Map(
    (
      (existingRecordsRes.data as Array<{
        student_id: string;
        parent_notified_at: string | null;
      }> | null) ?? []
    ).map((r) => [r.student_id, r.parent_notified_at])
  );

  const upsertRows = parsed.data.entries.map((entry) => ({
    tenant_id: ctx.tenant.id,
    session_id: sessionRow.id as string,
    student_id: entry.studentId,
    attendance_date: parsed.data.attendanceDate,
    shift: parsed.data.shift,
    status: entry.status,
    leave_reason:
      entry.status === "leave" ? entry.leaveReason || null : null,
    parent_notified_at: existingNotifiedMap.get(entry.studentId) ?? null,
  }));

  const { error: recErr } = await supabase
    .from("attendance_records")
    .upsert(upsertRows, {
      onConflict: "tenant_id,student_id,attendance_date,shift",
    });

  if (recErr) {
    return { error: recErr.message };
  }

  let queuedAlertsCount = 0;
  let queuedChannelLabel = "WhatsApp";
  const absentEntries = parsed.data.entries.filter((e) => e.status === "absent");

  if (absentEntries.length > 0) {
    const isSmsSelected =
      parsed.data.queueAbsentAlerts && parsed.data.alertChannel === "sms";
    const waCfg = await loadTenantWhatsAppRuntimeConfig(ctx.tenant.id);

    let shouldTriggerAlerts = false;
    if (isSmsSelected) {
      shouldTriggerAlerts = true;
      queuedChannelLabel = "SMS";
    } else {
      const autoAbsentEnabled = Boolean(
        waCfg?.autoSendEnabled &&
          (waCfg?.autoAbsentEnabled ?? waCfg?.autoOnAbsent)
      );
      if (autoAbsentEnabled && waCfg) {
        if (waCfg.providerMode === "qr_gateway") {
          const liveSession = await getTenantWhatsAppSessionStatus(ctx.tenant.id);
          shouldTriggerAlerts = liveSession.status === "connected";
        } else if (waCfg.providerMode === "meta_cloud_api") {
          shouldTriggerAlerts = Boolean(
            waCfg.metaPhoneNumberId && waCfg.accessToken
          );
        } else if (waCfg.providerMode === "custom_gateway") {
          shouldTriggerAlerts = Boolean(waCfg.customGatewayUrl);
        } else {
          shouldTriggerAlerts = true;
        }
      }
    }

    if (shouldTriggerAlerts) {
      const dbClient = hasServiceRoleEnv()
        ? createSupabaseAdminClient()
        : supabase;
      const absentStudentIds = absentEntries.map((e) => e.studentId);

      const studentsList =
        (studentsRes.data as Array<
          Pick<Student, "id" | "full_name" | "family_id">
        > | null) ?? [];
      const studentMap = new Map(studentsList.map((s) => [s.id, s]));
      const familyIds = Array.from(new Set(studentsList.map((s) => s.family_id)));

      const [existingAlertLogsRes, famRes] = await Promise.all([
        dbClient
          .from("notification_logs")
          .select("student_id")
          .eq("tenant_id", ctx.tenant.id)
          .eq("attendance_date", parsed.data.attendanceDate)
          .in("event_type", ["absent_alert", "student_absent"])
          .in("student_id", absentStudentIds)
          .in("status", ["queued", "sent", "delivered"]),
        familyIds.length > 0
          ? supabase
              .from("families")
              .select("id, father_name, father_phone, guardian_phone, mother_phone")
              .eq("tenant_id", ctx.tenant.id)
              .in("id", familyIds)
          : Promise.resolve({ data: [] }),
      ]);

      const alreadySentStudentIds = new Set<string>(
        ((existingAlertLogsRes.data ?? []) as Array<{ student_id: string | null }>)
          .map((row) => row.student_id)
          .filter((id): id is string => Boolean(id))
      );

      for (const [studentId, notifiedAt] of existingNotifiedMap.entries()) {
        if (notifiedAt) {
          alreadySentStudentIds.add(studentId);
        }
      }

      const familyMap = new Map(
        (
          (famRes.data ?? []) as Array<
            Pick<
              Family,
              "id" | "father_name" | "father_phone" | "guardian_phone" | "mother_phone"
            >
          >
        ).map((f) => [f.id, f])
      );

      let templateBody = waCfg?.absentTemplate || DEFAULT_QR_ABSENT_TEMPLATE;
      let skipSmsDisabled = false;
      if (isSmsSelected) {
        const templateMap = await loadTenantTemplateMap(supabase, ctx.tenant.id);
        const smsCustom = templateMap.get("student_absent:sms");
        if (smsCustom && !smsCustom.isActive) {
          skipSmsDisabled = true;
        } else if (smsCustom?.bodyTemplate) {
          templateBody = smsCustom.bodyTemplate;
        }
      }

      const candidates = skipSmsDisabled
        ? []
        : absentEntries.map((entry) => {
            const st = studentMap.get(entry.studentId);
            const fam = st ? familyMap.get(st.family_id) : undefined;
            const primaryPhone =
              fam?.father_phone || fam?.guardian_phone || fam?.mother_phone || null;
            return {
              studentId: entry.studentId,
              studentName: st?.full_name ?? "Student",
              fatherName: fam?.father_name ?? "Parent",
              recipientPhone: primaryPhone,
            };
          });

      const isQrGateway = !isSmsSelected && waCfg?.providerMode === "qr_gateway";
      const notifRows = buildAbsentAlertLogInserts({
        tenantId: ctx.tenant.id,
        actorUserId: ctx.userId,
        schoolName: ctx.tenant.name,
        className: classNameLabel,
        sectionName: sectionNameLabel,
        attendanceDate: parsed.data.attendanceDate,
        shift: parsed.data.shift,
        channel: isSmsSelected ? "sms" : "whatsapp",
        eventType: isSmsSelected ? "student_absent" : "absent_alert",
        templateBody,
        creditsPerMessage: isQrGateway ? 0 : 1,
        candidates,
        alreadySentStudentIds,
      });

      if (notifRows.length > 0) {
        const { data: insertedLogs, error: nErr } = await dbClient
          .from("notification_logs")
          .insert(notifRows)
          .select("*");

        if (!nErr && insertedLogs && insertedLogs.length > 0) {
          const logsToDispatch = insertedLogs as NotificationLog[];
          queuedAlertsCount = logsToDispatch.length;

          // Dispatch in the background after the response so Save Attendance returns immediately
          const tenantId = ctx.tenant.id;
          const actorUserId = ctx.userId;
          const schoolMask = ctx.tenant.short_name || ctx.tenant.name;
          const attendanceDate = parsed.data.attendanceDate;
          const shift = parsed.data.shift;

          after(async () => {
            try {
              const bgClient = hasServiceRoleEnv()
                ? createSupabaseAdminClient()
                : await createSupabaseServerClient();

              await dispatchNotificationBatchRows({
                supabase: bgClient,
                tenantId,
                actorUserId,
                schoolMask,
                logs: logsToDispatch,
                allowRetry: false,
              });

              const { data: sentRows } = await bgClient
                .from("notification_logs")
                .select("student_id")
                .eq("tenant_id", tenantId)
                .in(
                  "id",
                  logsToDispatch.map((l) => l.id)
                )
                .in("status", ["sent", "delivered"]);

              const notifiedStudentIds = Array.from(
                new Set(
                  ((sentRows ?? []) as Array<{ student_id: string | null }>)
                    .map((r) => r.student_id)
                    .filter((id): id is string => Boolean(id))
                )
              );

              if (notifiedStudentIds.length > 0) {
                await bgClient
                  .from("attendance_records")
                  .update({ parent_notified_at: new Date().toISOString() })
                  .eq("tenant_id", tenantId)
                  .eq("attendance_date", attendanceDate)
                  .eq("shift", shift)
                  .in("student_id", notifiedStudentIds);
              }
            } catch (err) {
              console.error("Background absent alert dispatch error:", err);
            }
          });
        }
      }
    }
  }

  const presentCount = parsed.data.entries.filter(
    (e) => e.status === "present"
  ).length;
  const absentCount = parsed.data.entries.filter(
    (e) => e.status === "absent"
  ).length;
  const lateCount = parsed.data.entries.filter((e) => e.status === "late").length;

  revalidateAcademicsOpsPaths(ctx.tenant.slug);
  return {
    success: true,
    message: `Saved ${parsed.data.attendanceDate} (${parsed.data.shift}) attendance: ${presentCount} present, ${absentCount} absent, ${lateCount} late${queuedAlertsCount > 0 ? ` — ${queuedAlertsCount} ${queuedChannelLabel} absent alert(s) dispatching in background` : ""}.`,
  };
}

export async function upsertTimetableSlotAction(
  slug: string,
  _prev: AcademicsOpsActionState,
  formData: FormData
): Promise<AcademicsOpsActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/teacher/timetable",
  });

  const parsed = TimetableSlotSchema.safeParse({
    slotId: String(formData.get("slotId") ?? "").trim() || undefined,
    academicYearId: formData.get("academicYearId"),
    classId: formData.get("classId"),
    sectionId: formData.get("sectionId"),
    shift: formData.get("shift"),
    dayOfWeek: formData.get("dayOfWeek"),
    periodNumber: formData.get("periodNumber"),
    startTime: formData.get("startTime"),
    endTime: formData.get("endTime"),
    subjectId: formData.get("subjectId"),
    teacherUserId:
      String(formData.get("teacherUserId") ?? "").trim() || undefined,
    roomLabel: String(formData.get("roomLabel") ?? "").trim() || undefined,
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const supabase = await createSupabaseServerClient();
  const { data: sec } = await supabase
    .from("sections")
    .select("id, class_id")
    .eq("tenant_id", ctx.tenant.id)
    .eq("id", parsed.data.sectionId)
    .maybeSingle();

  if (!sec || sec.class_id !== parsed.data.classId) {
    return {
      error: "Selected section does not belong to the chosen class.",
      fieldErrors: { sectionId: ["Choose a section inside this class."] },
    };
  }

  const rowPayload = {
    tenant_id: ctx.tenant.id,
    academic_year_id: parsed.data.academicYearId,
    class_id: parsed.data.classId,
    section_id: parsed.data.sectionId,
    shift: parsed.data.shift,
    day_of_week: parsed.data.dayOfWeek,
    period_number: parsed.data.periodNumber,
    start_time: normalizeHhMm(parsed.data.startTime),
    end_time: normalizeHhMm(parsed.data.endTime),
    subject_id: parsed.data.subjectId,
    teacher_user_id: parsed.data.teacherUserId || null,
    room_label: parsed.data.roomLabel || null,
  };

  const { error } = parsed.data.slotId
    ? await supabase
        .from("timetable_slots")
        .update(rowPayload)
        .eq("id", parsed.data.slotId)
        .eq("tenant_id", ctx.tenant.id)
    : await supabase.from("timetable_slots").insert(rowPayload);

  if (error) {
    if (isUniqueViolation(error)) {
      const msg = error.message?.toLowerCase() ?? "";
      return {
        error: msg.includes("teacher_conflict")
          ? "Teacher Conflict: This teacher is already assigned to another class during the same shift, day, and period."
          : "Slot Already Filled: This section already has a subject scheduled for that day and period.",
      };
    }
    return { error: error.message };
  }

  revalidateAcademicsOpsPaths(ctx.tenant.slug);
  return {
    success: true,
    message: `Saved Period ${parsed.data.periodNumber} timetable slot.`,
  };
}

export async function deleteTimetableSlotAction(
  slug: string,
  slotId: string
): Promise<AcademicsOpsActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/teacher/timetable",
  });

  if (!z.uuid().safeParse(slotId).success) {
    return { error: "Invalid timetable slot ID." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("timetable_slots")
    .delete()
    .eq("id", slotId)
    .eq("tenant_id", ctx.tenant.id);

  if (error) return { error: error.message };

  revalidateAcademicsOpsPaths(ctx.tenant.slug);
  return { success: true, message: "Removed timetable period." };
}

export async function seedDefaultGradingScaleAction(
  slug: string
): Promise<AcademicsOpsActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/teacher/exams",
  });

  const supabase = await createSupabaseServerClient();
  const { data: existing } = await supabase
    .from("grading_scales")
    .select("id")
    .eq("tenant_id", ctx.tenant.id)
    .limit(1);

  if (existing && existing.length > 0) {
    return {
      success: true,
      message: "Grading scale is already configured for your campus.",
    };
  }

  const { error } = await supabase.from("grading_scales").insert({
    tenant_id: ctx.tenant.id,
    name: "Standard Pakistani BISE Scale (A+ to F)",
    is_default: true,
    rules: DEFAULT_PAKISTANI_GRADING_RULES,
  });

  if (error) return { error: error.message };

  revalidateAcademicsOpsPaths(ctx.tenant.slug);
  return {
    success: true,
    message: "Added Standard Pakistani BISE Grading Scale (A+ to F).",
  };
}

export async function upsertExamTermAction(
  slug: string,
  _prev: AcademicsOpsActionState,
  formData: FormData
): Promise<AcademicsOpsActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/teacher/exams",
  });

  const parsed = ExamTermSchema.safeParse({
    termId: String(formData.get("termId") ?? "").trim() || undefined,
    academicYearId: formData.get("academicYearId"),
    name: formData.get("name"),
    termType: formData.get("termType"),
    weightagePercent: formData.get("weightagePercent"),
    gradingScaleId:
      String(formData.get("gradingScaleId") ?? "").trim() || undefined,
    startDate: String(formData.get("startDate") ?? "").trim() || undefined,
    endDate: String(formData.get("endDate") ?? "").trim() || undefined,
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const supabase = await createSupabaseServerClient();
  const payload = {
    tenant_id: ctx.tenant.id,
    academic_year_id: parsed.data.academicYearId,
    name: parsed.data.name,
    term_type: parsed.data.termType,
    weightage_percent: parsed.data.weightagePercent,
    grading_scale_id: parsed.data.gradingScaleId || null,
    start_date: parsed.data.startDate || null,
    end_date: parsed.data.endDate || null,
  };

  const { error } = parsed.data.termId
    ? await supabase
        .from("exam_terms")
        .update(payload)
        .eq("id", parsed.data.termId)
        .eq("tenant_id", ctx.tenant.id)
    : await supabase.from("exam_terms").insert(payload);

  if (error) {
    return {
      error: isUniqueViolation(error)
        ? `Exam term "${parsed.data.name}" already exists in this academic year.`
        : error.message,
    };
  }

  revalidateAcademicsOpsPaths(ctx.tenant.slug);
  return {
    success: true,
    message: `Saved exam term "${parsed.data.name}".`,
  };
}

export async function toggleExamPublishAction(
  slug: string,
  termId: string,
  nextPublished: boolean,
  notifyChannel: "auto" | "none" | "sms" | "whatsapp" = "auto"
): Promise<AcademicsOpsActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/teacher/exams",
  });

  if (!z.uuid().safeParse(termId).success) {
    return { error: "Invalid exam term ID." };
  }

  const supabase = await createSupabaseServerClient();
  const { data: termRow, error } = await supabase
    .from("exam_terms")
    .update({
      is_published: nextPublished,
      published_at: nextPublished ? new Date().toISOString() : null,
    })
    .eq("id", termId)
    .eq("tenant_id", ctx.tenant.id)
    .select("id, name")
    .maybeSingle();

  if (error) return { error: error.message };

  let resolvedChannel: "none" | "sms" | "whatsapp" =
    notifyChannel === "auto" ? "none" : notifyChannel;
  if (nextPublished && notifyChannel === "auto") {
    const waCfg = await loadTenantWhatsAppRuntimeConfig(ctx.tenant.id);
    if (shouldAutoDispatchWhatsApp(waCfg, "autoOnExamPublish")) {
      resolvedChannel = "whatsapp";
    }
  }

  let queuedAlertsCount = 0;
  let autoSentCount = 0;
  if (nextPublished && resolvedChannel !== "none") {
    const [summariesRes, templateMap, classesRes] = await Promise.all([
      supabase
        .from("exam_result_summaries")
        .select("student_id, class_id, obtained_marks, total_marks, percentage, grade, class_position")
        .eq("tenant_id", ctx.tenant.id)
        .eq("exam_term_id", termId),
      loadTenantTemplateMap(supabase, ctx.tenant.id),
      supabase
        .from("classes")
        .select("id, name")
        .eq("tenant_id", ctx.tenant.id),
    ]);

    const summaries = (summariesRes.data as Array<{
      student_id: string;
      class_id: string;
      obtained_marks: number;
      total_marks: number;
      percentage: number;
      grade: string;
      class_position: number | null;
    }> | null) ?? [];

    if (summaries.length > 0) {
      const studentIds = Array.from(new Set(summaries.map((s) => s.student_id)));
      const { data: studentsData } = await supabase
        .from("students")
        .select("id, full_name, family_id")
        .eq("tenant_id", ctx.tenant.id)
        .in("id", studentIds);

      const studentsList = (studentsData as Array<
        Pick<Student, "id" | "full_name" | "family_id">
      > | null) ?? [];
      const familyIds = Array.from(new Set(studentsList.map((s) => s.family_id)));

      const { data: famData } =
        familyIds.length > 0
          ? await supabase
              .from("families")
              .select("id, father_name, father_phone")
              .eq("tenant_id", ctx.tenant.id)
              .in("id", familyIds)
          : { data: [] };

      const studentMap = new Map(studentsList.map((s) => [s.id, s]));
      const familyMap = new Map(
        ((famData ?? []) as Array<Pick<Family, "id" | "father_name" | "father_phone">>).map(
          (f) => [f.id, f]
        )
      );
      const classMap = new Map(
        ((classesRes.data ?? []) as Array<Pick<SchoolClass, "id" | "name">>).map(
          (c) => [c.id, c.name]
        )
      );

      const notifRows = summaries
        .map((sum) => {
          const st = studentMap.get(sum.student_id);
          const fam = st ? familyMap.get(st.family_id) : undefined;
          if (!st || !fam?.father_phone) return null;

          const marksText = `${Number(sum.obtained_marks)}/${Number(sum.total_marks)} (${Number(sum.percentage).toFixed(1)}%, Grade ${sum.grade}${sum.class_position ? `, Pos #${sum.class_position}` : ""})`;
          const resolved = resolveRenderedTemplate({
            templateMap,
            eventType: "exam_results_published",
            channel: resolvedChannel,
            vars: {
              student_name: st.full_name,
              father_name: fam.father_name,
              class_name: classMap.get(sum.class_id) ?? "Class",
              marks: marksText,
              school_name: ctx.tenant.name,
              date: termRow?.name ?? "Exam Term",
            },
            fallbackBody: `Exam results for ${st.full_name} are published (${marksText}).`,
          });

          if (resolved.skippedDisabled) return null;

          return {
            tenant_id: ctx.tenant.id,
            event_type: "exam_results_published" as const,
            channel: resolvedChannel,
            recipient_phone: fam.father_phone,
            recipient_name: fam.father_name,
            student_id: st.id,
            rendered_body: resolved.body,
            status: "queued" as const,
            credits_used: 1,
            sent_by: ctx.userId,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      if (notifRows.length > 0) {
        const { data: insertedLogs, error: nErr } = await supabase
          .from("notification_logs")
          .insert(notifRows)
          .select("*");
        if (!nErr) {
          queuedAlertsCount = notifRows.length;
          const autoRes = await autoDispatchInsertedLogsIfEnabled({
            supabase,
            tenantId: ctx.tenant.id,
            actorUserId: ctx.userId,
            schoolMask: ctx.tenant.short_name || ctx.tenant.name,
            insertedLogs: (insertedLogs as NotificationLog[] | null) ?? [],
            eventKey: "autoOnExamPublish",
          });
          if (autoRes) {
            autoSentCount = autoRes.sentCount;
          }
        }
      }
    }
  }

  await supabase.from("audit_logs").insert({
    tenant_id: ctx.tenant.id,
    actor_user_id: ctx.userId,
    action: nextPublished ? "exam.term.published" : "exam.term.unpublished",
    entity_type: "exam_term",
    entity_id: termId,
    details: { queued_alerts: queuedAlertsCount, auto_sent: autoSentCount },
  });

  revalidateAcademicsOpsPaths(ctx.tenant.slug);
  return {
    success: true,
    message: nextPublished
      ? `Exam term published — result cards are now visible in Parent Portal${autoSentCount > 0 ? ` and auto-sent ${autoSentCount} WhatsApp notice(s)` : queuedAlertsCount > 0 ? ` and queued ${queuedAlertsCount} ${resolvedChannel.toUpperCase()} alert(s)` : ""}!`
      : "Exam term set back to draft (hidden from Parent Portal).",
  };
}

export async function upsertDateSheetEntryAction(
  slug: string,
  _prev: AcademicsOpsActionState,
  formData: FormData
): Promise<AcademicsOpsActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/teacher/exams",
  });

  const parsed = DateSheetEntrySchema.safeParse({
    examTermId: formData.get("examTermId"),
    classId: formData.get("classId"),
    subjectId: formData.get("subjectId"),
    examDate: formData.get("examDate"),
    shift: formData.get("shift") || "morning",
    startTime: formData.get("startTime") || "09:00",
    endTime: formData.get("endTime") || "12:00",
    totalMarks: formData.get("totalMarks") || 100,
    passingMarks: formData.get("passingMarks") || 33,
    roomLabel: String(formData.get("roomLabel") ?? "").trim() || undefined,
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("exam_date_sheet_entries").upsert(
    {
      tenant_id: ctx.tenant.id,
      exam_term_id: parsed.data.examTermId,
      class_id: parsed.data.classId,
      subject_id: parsed.data.subjectId,
      exam_date: parsed.data.examDate,
      shift: parsed.data.shift,
      start_time: normalizeHhMm(parsed.data.startTime),
      end_time: normalizeHhMm(parsed.data.endTime),
      total_marks: parsed.data.totalMarks,
      passing_marks: parsed.data.passingMarks,
      room_label: parsed.data.roomLabel || null,
    },
    { onConflict: "tenant_id,exam_term_id,class_id,subject_id" }
  );

  if (error) return { error: error.message };

  revalidateAcademicsOpsPaths(ctx.tenant.slug);
  return { success: true, message: "Saved date sheet paper schedule." };
}

export async function deleteDateSheetEntryAction(
  slug: string,
  entryId: string
): Promise<AcademicsOpsActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/teacher/exams",
  });

  if (!z.uuid().safeParse(entryId).success) {
    return { error: "Invalid date sheet ID." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("exam_date_sheet_entries")
    .delete()
    .eq("id", entryId)
    .eq("tenant_id", ctx.tenant.id);

  if (error) return { error: error.message };

  revalidateAcademicsOpsPaths(ctx.tenant.slug);
  return { success: true, message: "Removed date sheet paper." };
}

export async function saveClassSubjectMarksAction(
  slug: string,
  _prev: AcademicsOpsActionState,
  formData: FormData
): Promise<AcademicsOpsActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["teacher", "school_admin"],
    nextPath: "/teacher/exams",
  });

  let rawEntries: unknown = [];
  try {
    rawEntries = JSON.parse(String(formData.get("entriesJson") ?? "[]"));
  } catch {
    return { error: "Invalid exam marks payload." };
  }

  const parsed = SaveClassSubjectMarksSchema.safeParse({
    examTermId: formData.get("examTermId"),
    classId: formData.get("classId"),
    subjectId: formData.get("subjectId"),
    maxMarks: formData.get("maxMarks"),
    entries: rawEntries,
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const maxMarks = parsed.data.maxMarks;
  for (const row of parsed.data.entries) {
    if (
      !row.isAbsent &&
      typeof row.obtainedMarks === "number" &&
      row.obtainedMarks > maxMarks
    ) {
      return {
        error: `Obtained marks (${row.obtainedMarks}) cannot exceed max marks (${maxMarks}).`,
      };
    }
  }

  const supabase = await createSupabaseServerClient();
  const upsertRows = parsed.data.entries.map((entry) => ({
    tenant_id: ctx.tenant.id,
    exam_term_id: parsed.data.examTermId,
    student_id: entry.studentId,
    class_id: parsed.data.classId,
    subject_id: parsed.data.subjectId,
    max_marks: maxMarks,
    obtained_marks: entry.isAbsent
      ? null
      : typeof entry.obtainedMarks === "number"
        ? entry.obtainedMarks
        : null,
    is_absent: entry.isAbsent,
    remarks: entry.remarks || null,
    entered_by: ctx.userId,
  }));

  const { error } = await supabase
    .from("exam_marks")
    .upsert(upsertRows, {
      onConflict: "tenant_id,exam_term_id,student_id,subject_id",
    });

  if (error) {
    return { error: error.message };
  }

  const summarySync = await syncExamResultSummariesForClass(
    supabase,
    ctx.tenant.id,
    parsed.data.examTermId,
    parsed.data.classId
  );

  if (summarySync.error) {
    return { error: summarySync.error };
  }

  revalidateAcademicsOpsPaths(ctx.tenant.slug);
  return {
    success: true,
    message: `Saved marks for ${upsertRows.length} student(s) and updated ${summarySync.count} class grades & positions.`,
  };
}

export async function updateStudentNarrativeAction(
  slug: string,
  _prev: AcademicsOpsActionState,
  formData: FormData
): Promise<AcademicsOpsActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["teacher", "school_admin"],
    nextPath: "/teacher/exams",
  });

  const parsed = UpdateStudentNarrativeSchema.safeParse({
    examTermId: formData.get("examTermId"),
    studentId: formData.get("studentId"),
    classId: formData.get("classId"),
    teacherNarrativeRemarks: formData.get("teacherNarrativeRemarks") ?? "",
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("exam_result_summaries")
    .update({
      teacher_narrative_remarks:
        parsed.data.teacherNarrativeRemarks || null,
    })
    .eq("tenant_id", ctx.tenant.id)
    .eq("exam_term_id", parsed.data.examTermId)
    .eq("student_id", parsed.data.studentId)
    .eq("class_id", parsed.data.classId);

  if (error) return { error: error.message };

  revalidateAcademicsOpsPaths(ctx.tenant.slug);
  return { success: true, message: "Saved student result card narrative remarks." };
}
