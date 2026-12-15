import * as z from "zod";
import { normalizePkPhone } from "@/lib/pk-format";
import type {
  NotificationChannel,
  NotificationEvent,
  NotificationStatus,
  WhatsAppProviderMode,
} from "@/types/database";

export const DEFAULT_QR_ABSENT_TEMPLATE =
  "Assalam-o-Alaikum, aap ka bacha {student_name} (Class: {class_name}) aaj {date} ko school se gair-hazir (Absent) hai. — {school_name}";

export const WHATSAPP_PROVIDER_MODES = [
  "qr_gateway",
  "meta_cloud_api",
  "custom_gateway",
  "platform_managed",
] as const satisfies readonly WhatsAppProviderMode[];

export const WHATSAPP_PROVIDER_MODE_LABELS: Record<WhatsAppProviderMode, string> = {
  qr_gateway: "QR Code Scan (No API)",
  meta_cloud_api: "Official Meta WhatsApp Cloud API",
  custom_gateway: "School WhatsApp Web / Custom Bridge URL",
  platform_managed: "Platform Automated Router (Zero Setup)",
};

export const NOTIFICATION_EVENT_VALUES = [
  "student_absent",
  "absent_alert",
  "fee_challan_generated",
  "fee_paid_receipt",
  "fee_defaulter_reminder",
  "exam_results_published",
  "student_birthday",
  "bulk_announcement",
] as const satisfies readonly NotificationEvent[];

export const NOTIFICATION_EVENT_LABELS: Record<NotificationEvent, string> = {
  student_absent: "Daily Absence Alert",
  absent_alert: "Daily Absence Alert (QR Auto)",
  fee_challan_generated: "Monthly Challan Issued",
  fee_paid_receipt: "Fee Payment Receipt",
  fee_defaulter_reminder: "Overdue Fee Reminder",
  exam_results_published: "Exam Results Published",
  student_birthday: "Student Birthday Wish",
  bulk_announcement: "Bulk Campus Announcement",
};

export const NOTIFICATION_EVENT_DESCRIPTIONS: Record<
  NotificationEvent,
  string
> = {
  student_absent:
    "Queued when teachers mark a student absent in daily shift attendance.",
  absent_alert:
    "Sent automatically via the campus WhatsApp session when a student is marked absent.",
  fee_challan_generated:
    "Queued when monthly barcoded fee challans are generated for a class.",
  fee_paid_receipt:
    "Queued when counter cash POS or online JazzCash/EasyPaisa payments clear.",
  fee_defaulter_reminder:
    "Targeted reminder for overdue or unpaid monthly fee balances.",
  exam_results_published:
    "Sent to parents when a Principal publishes term exam result cards.",
  student_birthday:
    "Warm greeting queued for students celebrating their birthday today.",
  bulk_announcement:
    "Broadcast notice to all parents, a class, or a specific shift section.",
};

export const NOTIFICATION_STATUS_LABELS: Record<NotificationStatus, string> = {
  queued: "Queued",
  sent: "Sent",
  delivered: "Delivered",
  failed: "Failed",
};

export const NOTIFICATION_CHANNEL_LABELS: Record<NotificationChannel, string> = {
  sms: "Branded SMS",
  whatsapp: "WhatsApp",
};

export const TEMPLATE_PLACEHOLDERS = [
  "{student_name}",
  "{father_name}",
  "{class_name}",
  "{section}",
  "{amount}",
  "{due_date}",
  "{challan_no}",
  "{receipt_no}",
  "{marks}",
  "{date}",
  "{shift}",
  "{school_name}",
  "{message}",
] as const;

export const ABSENT_TEMPLATE_PLACEHOLDERS = [
  "{student_name}",
  "{father_name}",
  "{class_name}",
  "{section}",
  "{date}",
  "{school_name}",
] as const;

export const REPORT_EXPORT_TYPES = [
  "students_roster",
  "fee_defaulters",
  "fee_collections",
  "attendance_summary",
  "notification_logs",
  "audit_trail",
] as const;

export type ReportExportType = (typeof REPORT_EXPORT_TYPES)[number];

export const REPORT_EXPORT_META: Record<
  ReportExportType,
  { label: string; description: string; filenamePrefix: string }
> = {
  students_roster: {
    label: "Active & Alumni Students Roster CSV",
    description:
      "Admission numbers, roll numbers, classes, shifts, father CNIC/mobile & household links.",
    filenamePrefix: "students-roster",
  },
  fee_defaulters: {
    label: "Fee Defaulters & Pending Balances CSV",
    description:
      "Unpaid, partial, and overdue challans with father contacts and remaining PKR due.",
    filenamePrefix: "fee-defaulters",
  },
  fee_collections: {
    label: "Verified Fee Collections Ledger CSV",
    description:
      "Paid receipts across Counter Cash POS, JazzCash, EasyPaisa, and Bank IBFT.",
    filenamePrefix: "fee-collections",
  },
  attendance_summary: {
    label: "30-Day Student Attendance Summary CSV",
    description:
      "Per-student present, absent, late, leave counts and attendance percentage.",
    filenamePrefix: "attendance-summary",
  },
  notification_logs: {
    label: "SMS & WhatsApp Delivery Log CSV",
    description:
      "All queued, sent, delivered, and failed alerts with provider IDs and credits.",
    filenamePrefix: "notification-logs",
  },
  audit_trail: {
    label: "Campus Security & Audit Trail CSV",
    description:
      "Immutable log of admissions, fee collections, exam publishing, staff & alerts.",
    filenamePrefix: "audit-trail",
  },
};

export const UpdateTemplateSchema = z.object({
  eventType: z.enum(NOTIFICATION_EVENT_VALUES),
  channel: z.enum(["sms", "whatsapp"]),
  name: z
    .string()
    .trim()
    .min(2, { error: "Template name is required." })
    .max(100),
  bodyTemplate: z
    .string()
    .trim()
    .min(8, { error: "Message template must be at least 8 characters." })
    .max(800, { error: "Keep templates under 800 characters." }),
  isActive: z.boolean(),
});

export const QueueBulkAnnouncementSchema = z.object({
  channel: z.enum(["sms", "whatsapp"]),
  targetScope: z.enum(["all_active", "class", "section"]),
  classId: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : undefined))
    .refine((v) => !v || z.uuid().safeParse(v).success, {
      error: "Select a valid class.",
    }),
  sectionId: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : undefined))
    .refine((v) => !v || z.uuid().safeParse(v).success, {
      error: "Select a valid section.",
    }),
  shift: z.enum(["all", "morning", "evening"]).default("all"),
  messageBody: z
    .string()
    .trim()
    .min(5, { error: "Enter an announcement message (minimum 5 characters)." })
    .max(600, { error: "Keep announcement messages concise (max 600 chars)." }),
  dispatchNow: z.boolean().default(true),
});

export const QueueDefaulterRemindersSchema = z.object({
  channel: z.enum(["sms", "whatsapp"]),
  onlyOverdue: z.boolean().default(true),
  classId: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : undefined))
    .refine((v) => !v || z.uuid().safeParse(v).success, {
      error: "Select a valid class filter.",
    }),
  dispatchNow: z.boolean().default(false),
});

export const QueueBirthdayWishesSchema = z.object({
  channel: z.enum(["sms", "whatsapp"]),
  targetDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Select a valid date (YYYY-MM-DD)." }),
  dispatchNow: z.boolean().default(false),
});

export const DispatchNotificationsSchema = z.object({
  channel: z.enum(["all", "sms", "whatsapp"]).default("all"),
  includeFailedRetry: z.boolean().default(false),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

export const SaveWhatsAppIntegrationSchema = z
  .object({
    providerMode: z.enum(WHATSAPP_PROVIDER_MODES).default("qr_gateway"),
    providerType: z.enum(["qr_gateway", "cloud_api"]).optional(),
    whatsappPhoneNumber: z
      .string()
      .trim()
      .optional()
      .refine((v) => !v || normalizePkPhone(v) !== null, {
        error: "Enter a valid Pakistani WhatsApp number (e.g. 0300-1234567).",
      }),
    metaPhoneNumberId: z.string().trim().max(80).optional(),
    metaWabaId: z.string().trim().max(80).optional(),
    customGatewayUrl: z
      .string()
      .trim()
      .max(300)
      .optional()
      .refine((v) => !v || /^https?:\/\/[^\s]+$/i.test(v), {
        error: "Enter a valid http:// or https:// webhook URL.",
      }),
    accessToken: z.string().trim().max(600).optional(),
    hasExistingToken: z.boolean().default(false),
    autoSendEnabled: z.boolean().default(true),
    autoAbsentEnabled: z.boolean().default(true),
    absentTemplate: z
      .string()
      .trim()
      .min(8, { error: "Absent template must be at least 8 characters." })
      .max(800)
      .optional(),
    autoOnAbsent: z.boolean().default(true),
    autoOnChallan: z.boolean().default(true),
    autoOnReceipt: z.boolean().default(true),
    autoOnExamPublish: z.boolean().default(true),
    autoOnBirthday: z.boolean().default(true),
  })
  .superRefine((data, ctx) => {
    if (data.providerMode === "meta_cloud_api") {
      if (!data.whatsappPhoneNumber) {
        ctx.addIssue({
          code: "custom",
          path: ["whatsappPhoneNumber"],
          message: "Enter your school's official WhatsApp number.",
        });
      }
      if (!data.metaPhoneNumberId) {
        ctx.addIssue({
          code: "custom",
          path: ["metaPhoneNumberId"],
          message: "Meta Cloud API Phone Number ID is required.",
        });
      }
      if (!data.accessToken && !data.hasExistingToken) {
        ctx.addIssue({
          code: "custom",
          path: ["accessToken"],
          message: "Meta Cloud API Permanent Access Token is required.",
        });
      }
    }
    if (data.providerMode === "custom_gateway") {
      if (!data.whatsappPhoneNumber) {
        ctx.addIssue({
          code: "custom",
          path: ["whatsappPhoneNumber"],
          message: "Enter the connected WhatsApp number for this bridge.",
        });
      }
      if (!data.customGatewayUrl) {
        ctx.addIssue({
          code: "custom",
          path: ["customGatewayUrl"],
          message: "Enter your WhatsApp Bridge / Gateway HTTP endpoint URL.",
        });
      }
    }
  });

export const SendTestWhatsAppSchema = z.object({
  recipientPhone: z
    .string()
    .trim()
    .refine((v) => normalizePkPhone(v) !== null, {
      error: "Enter a valid Pakistani test recipient number (0300-1234567).",
    }),
  message: z
    .string()
    .trim()
    .min(5, { error: "Test message must be at least 5 characters." })
    .max(400)
    .optional(),
});

export interface TemplateVariableMap {
  student_name?: string | null;
  father_name?: string | null;
  class_name?: string | null;
  section?: string | null;
  amount?: string | number | null;
  due_date?: string | null;
  challan_no?: string | null;
  receipt_no?: string | null;
  marks?: string | null;
  date?: string | null;
  shift?: string | null;
  school_name?: string | null;
  message?: string | null;
}

export function renderNotificationTemplate(
  templateBody: string,
  vars: TemplateVariableMap
): string {
  const entries: Array<[string, string]> = [
    ["{student_name}", vars.student_name ?? "Student"],
    ["{father_name}", vars.father_name ?? "Parent"],
    ["{class_name}", vars.class_name ?? ""],
    ["{section}", vars.section ?? ""],
    [
      "{amount}",
      vars.amount !== null && vars.amount !== undefined
        ? typeof vars.amount === "number"
          ? vars.amount.toLocaleString("en-PK")
          : String(vars.amount)
        : "0",
    ],
    ["{due_date}", vars.due_date ?? ""],
    ["{challan_no}", vars.challan_no ?? ""],
    ["{receipt_no}", vars.receipt_no ?? ""],
    ["{marks}", vars.marks ?? vars.message ?? ""],
    ["{date}", vars.date ?? ""],
    ["{shift}", vars.shift ?? ""],
    ["{school_name}", vars.school_name ?? "School Campus"],
    ["{message}", vars.message ?? ""],
  ];

  let rendered = templateBody;
  for (const [token, value] of entries) {
    rendered = rendered.split(token).join(value);
  }
  return rendered.replace(/[ \t]{2,}/g, " ").trim();
}

export function isBirthdayOnMonthDay(
  dateOfBirthIso: string | null | undefined,
  targetDateIso: string
): boolean {
  if (!dateOfBirthIso || !/^\d{4}-\d{2}-\d{2}/.test(dateOfBirthIso)) {
    return false;
  }
  return dateOfBirthIso.slice(5, 10) === targetDateIso.slice(5, 10);
}

/**
 * Escapes a single CSV value while neutralizing spreadsheet formula injection
 * (`=`, `+`, `-`, `@`, tab, CR) as well as RFC 4180 quotes/commas/newlines.
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

export function buildCsvDocument(
  headers: readonly string[],
  rows: readonly (readonly unknown[])[]
): string {
  const headerLine = headers.map(escapeCsvCell).join(",");
  const bodyLines = rows.map((row) => row.map(escapeCsvCell).join(","));
  return `\uFEFF${[headerLine, ...bodyLines].join("\r\n")}\r\n`;
}

export function getAuditActionCategory(action: string): string {
  const prefix = action.split(".")[0]?.toLowerCase() ?? "system";
  switch (prefix) {
    case "student":
    case "inquiry":
    case "certificate":
      return "admissions";
    case "fee":
    case "gateway":
      return "fees";
    case "exam":
    case "attendance":
    case "timetable":
      return "academics";
    case "comms":
      return "comms";
    case "staff":
    case "campus":
      return "campus";
    case "tenant":
    case "plan":
      return "platform";
    default:
      return "system";
  }
}

