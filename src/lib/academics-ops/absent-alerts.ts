import {
  DEFAULT_QR_ABSENT_TEMPLATE,
  renderNotificationTemplate,
} from "@/lib/comms/schemas";
import type { ShiftType } from "@/types/database";

export interface AbsentAlertCandidate {
  studentId: string;
  studentName: string;
  fatherName: string;
  recipientPhone: string | null;
}

export interface AbsentAlertLogInsert {
  tenant_id: string;
  student_id: string;
  recipient_phone: string;
  recipient_name: string | null;
  channel: "whatsapp" | "sms";
  event_type: "absent_alert" | "student_absent";
  attendance_date: string;
  rendered_body: string;
  status: "queued";
  credits_used: number;
  sent_by: string;
}

/**
 * Filters out absent students who already have an absent_alert/student_absent log
 * for the same tenant and attendance_date so re-saving or editing attendance never
 * sends duplicate WhatsApp messages to parents.
 */
export function filterDeduplicatedAbsentCandidates(
  candidates: AbsentAlertCandidate[],
  alreadySentStudentIds: ReadonlySet<string>
): AbsentAlertCandidate[] {
  const seenInBatch = new Set<string>();
  const eligible: AbsentAlertCandidate[] = [];

  for (const candidate of candidates) {
    if (!candidate.recipientPhone?.trim()) continue;
    if (alreadySentStudentIds.has(candidate.studentId)) continue;
    if (seenInBatch.has(candidate.studentId)) continue;
    seenInBatch.add(candidate.studentId);
    eligible.push(candidate);
  }

  return eligible;
}

/**
 * Builds `notification_logs` insert payloads for eligible absent students using
 * the campus's configured `absent_template` (or default Roman-Urdu template).
 */
export function buildAbsentAlertLogInserts(params: {
  tenantId: string;
  actorUserId: string;
  schoolName: string;
  className: string;
  sectionName: string;
  attendanceDate: string;
  shift: ShiftType;
  channel: "whatsapp" | "sms";
  eventType: "absent_alert" | "student_absent";
  templateBody: string;
  creditsPerMessage: number;
  candidates: AbsentAlertCandidate[];
  alreadySentStudentIds: ReadonlySet<string>;
}): AbsentAlertLogInsert[] {
  const eligible = filterDeduplicatedAbsentCandidates(
    params.candidates,
    params.alreadySentStudentIds
  );

  const template = params.templateBody.trim() || DEFAULT_QR_ABSENT_TEMPLATE;

  return eligible.map((item) => ({
    tenant_id: params.tenantId,
    student_id: item.studentId,
    recipient_phone: item.recipientPhone!.trim(),
    recipient_name: item.fatherName || null,
    channel: params.channel,
    event_type: params.eventType,
    attendance_date: params.attendanceDate,
    rendered_body: renderNotificationTemplate(template, {
      student_name: item.studentName,
      father_name: item.fatherName,
      class_name: params.className,
      section: params.sectionName,
      date: params.attendanceDate,
      shift: params.shift === "morning" ? "Morning" : "Evening",
      school_name: params.schoolName,
    }),
    status: "queued" as const,
    credits_used: Math.max(0, params.creditsPerMessage),
    sent_by: params.actorUserId,
  }));
}
