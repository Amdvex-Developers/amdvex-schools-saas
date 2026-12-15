"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { requireTenantSession } from "@/lib/auth/dal";
import { encryptSecret, maskSecretTail } from "@/lib/comms/crypto";
import { dispatchViaCommsProvider } from "@/lib/comms/provider";
import {
  DispatchNotificationsSchema,
  QueueBirthdayWishesSchema,
  QueueBulkAnnouncementSchema,
  QueueDefaulterRemindersSchema,
  SaveWhatsAppIntegrationSchema,
  SendTestWhatsAppSchema,
  UpdateTemplateSchema,
  WHATSAPP_PROVIDER_MODE_LABELS,
  isBirthdayOnMonthDay,
} from "@/lib/comms/schemas";
import {
  dispatchNotificationBatchRows,
  loadTenantTemplateMap,
  loadTenantWhatsAppRuntimeConfig,
  resolveRenderedTemplate,
} from "@/lib/comms/templates-server";
import { formatPKR, normalizePkPhone, SHIFT_LABELS } from "@/lib/pk-format";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { DEFAULT_NOTIFICATION_TEMPLATES } from "@/lib/super-admin/provisioning";
import type {
  Family,
  FeeVoucher,
  NotificationLog,
  SchoolClass,
  Student,
} from "@/types/database";

export interface CommsActionState {
  success?: boolean;
  message?: string;
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
}

function revalidateCommsPaths(slug: string) {
  const base = `/tenant/${slug}`;
  revalidatePath(base, "layout");
  revalidatePath(`${base}/admin`);
  revalidatePath(`${base}/admin/communications`);
  revalidatePath(`${base}/admin/settings`);
  revalidatePath(`${base}/admin/reports`);
  revalidatePath(`${base}/accountant/challans`);
  revalidatePath(`${base}/parent`);
  revalidatePath("/super-admin");
}

function failValidation(error: z.ZodError): CommsActionState {
  return {
    error: "Please fix the highlighted fields.",
    fieldErrors: z.flattenError(error).fieldErrors,
  };
}

export async function seedDefaultNotificationTemplatesAction(
  slug: string
): Promise<CommsActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/communications",
  });

  const supabase = await createSupabaseServerClient();
  const rows = DEFAULT_NOTIFICATION_TEMPLATES.flatMap((tpl) => [
    {
      tenant_id: ctx.tenant.id,
      event_type: tpl.event_type,
      channel: "sms" as const,
      name: `${tpl.name} (SMS)`,
      body_template: tpl.body_template,
      is_active: true,
    },
    {
      tenant_id: ctx.tenant.id,
      event_type: tpl.event_type,
      channel: "whatsapp" as const,
      name: `${tpl.name} (WhatsApp)`,
      body_template: tpl.body_template,
      is_active: true,
    },
  ]);

  const { error } = await supabase
    .from("notification_templates")
    .upsert(rows, {
      onConflict: "tenant_id,event_type,channel",
      ignoreDuplicates: true,
    });

  if (error) {
    return { error: error.message };
  }

  await supabase.from("audit_logs").insert({
    tenant_id: ctx.tenant.id,
    actor_user_id: ctx.userId,
    action: "comms.templates.seeded",
    entity_type: "notification_template",
    details: { count: rows.length },
  });

  revalidateCommsPaths(ctx.tenant.slug);
  return {
    success: true,
    message:
      "Ensured all 14 Pakistani SMS & WhatsApp notification templates exist for this campus.",
  };
}

export async function updateNotificationTemplateAction(
  slug: string,
  _prev: CommsActionState,
  formData: FormData
): Promise<CommsActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/communications",
  });

  const parsed = UpdateTemplateSchema.safeParse({
    eventType: formData.get("eventType"),
    channel: formData.get("channel"),
    name: formData.get("name"),
    bodyTemplate: formData.get("bodyTemplate"),
    isActive: formData.get("isActive") === "on" || formData.get("isActive") === "true",
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("notification_templates").upsert(
    {
      tenant_id: ctx.tenant.id,
      event_type: parsed.data.eventType,
      channel: parsed.data.channel,
      name: parsed.data.name,
      body_template: parsed.data.bodyTemplate,
      is_active: parsed.data.isActive,
    },
    { onConflict: "tenant_id,event_type,channel" }
  );

  if (error) {
    return { error: error.message };
  }

  await supabase.from("audit_logs").insert({
    tenant_id: ctx.tenant.id,
    actor_user_id: ctx.userId,
    action: "comms.template.updated",
    entity_type: "notification_template",
    details: {
      event_type: parsed.data.eventType,
      channel: parsed.data.channel,
      is_active: parsed.data.isActive,
    },
  });

  revalidateCommsPaths(ctx.tenant.slug);
  return {
    success: true,
    message: `Saved ${parsed.data.channel.toUpperCase()} template "${parsed.data.name}".`,
  };
}

export async function queueBulkAnnouncementAction(
  slug: string,
  _prev: CommsActionState,
  formData: FormData
): Promise<CommsActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/communications",
  });

  const parsed = QueueBulkAnnouncementSchema.safeParse({
    channel: formData.get("channel") || "whatsapp",
    targetScope: formData.get("targetScope") || "all_active",
    classId: String(formData.get("classId") ?? "").trim() || undefined,
    sectionId: String(formData.get("sectionId") ?? "").trim() || undefined,
    shift: formData.get("shift") || "all",
    messageBody: formData.get("messageBody"),
    dispatchNow: formData.get("dispatchNow") === "on",
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  if (parsed.data.targetScope === "class" && !parsed.data.classId) {
    return { error: "Select a class for class-level announcements." };
  }
  if (parsed.data.targetScope === "section" && !parsed.data.sectionId) {
    return { error: "Select a section for section-level announcements." };
  }

  const supabase = await createSupabaseServerClient();

  let studentsQuery = supabase
    .from("students")
    .select("id, full_name, class_id, section_id, shift, family_id")
    .eq("tenant_id", ctx.tenant.id)
    .eq("status", "active");

  if (parsed.data.targetScope === "class" && parsed.data.classId) {
    studentsQuery = studentsQuery.eq("class_id", parsed.data.classId);
  } else if (parsed.data.targetScope === "section" && parsed.data.sectionId) {
    studentsQuery = studentsQuery.eq("section_id", parsed.data.sectionId);
  }

  if (parsed.data.shift !== "all") {
    studentsQuery = studentsQuery.eq("shift", parsed.data.shift);
  }

  const [studentsRes, classesRes, templateMap] = await Promise.all([
    studentsQuery,
    supabase
      .from("classes")
      .select("id, name")
      .eq("tenant_id", ctx.tenant.id),
    loadTenantTemplateMap(supabase, ctx.tenant.id),
  ]);

  const students =
    (studentsRes.data as Array<
      Pick<
        Student,
        "id" | "full_name" | "class_id" | "section_id" | "shift" | "family_id"
      >
    > | null) ?? [];

  if (students.length === 0) {
    return { error: "No active students match your announcement audience." };
  }

  const familyIds = Array.from(new Set(students.map((s) => s.family_id)));
  const { data: familiesData } = await supabase
    .from("families")
    .select("id, father_name, father_phone")
    .eq("tenant_id", ctx.tenant.id)
    .in("id", familyIds);

  const familyMap = new Map(
    (
      (familiesData ?? []) as Array<
        Pick<Family, "id" | "father_name" | "father_phone">
      >
    ).map((f) => [f.id, f])
  );
  const classMap = new Map(
    ((classesRes.data ?? []) as Array<Pick<SchoolClass, "id" | "name">>).map(
      (c) => [c.id, c.name]
    )
  );

  // Deduplicate per phone per family household so multi-child siblings get a concise notice
  const seenPhones = new Set<string>();
  const inserts: Array<{
    tenant_id: string;
    event_type: "bulk_announcement";
    channel: "sms" | "whatsapp";
    recipient_phone: string;
    recipient_name: string | null;
    student_id: string;
    rendered_body: string;
    status: "queued";
    credits_used: number;
    sent_by: string;
  }> = [];

  for (const st of students) {
    const fam = familyMap.get(st.family_id);
    if (!fam?.father_phone || seenPhones.has(fam.father_phone)) continue;
    seenPhones.add(fam.father_phone);

    const resolved = resolveRenderedTemplate({
      templateMap,
      eventType: "bulk_announcement",
      channel: parsed.data.channel,
      vars: {
        student_name: st.full_name,
        father_name: fam.father_name,
        class_name: classMap.get(st.class_id) ?? "Campus",
        shift: SHIFT_LABELS[st.shift],
        school_name: ctx.tenant.name,
        marks: parsed.data.messageBody,
        message: parsed.data.messageBody,
      },
      fallbackBody: `${ctx.tenant.name}: ${parsed.data.messageBody}`,
    });

    const renderedBody = resolved.skippedDisabled
      ? `${ctx.tenant.name}: ${parsed.data.messageBody}`
      : resolved.body;

    inserts.push({
      tenant_id: ctx.tenant.id,
      event_type: "bulk_announcement",
      channel: parsed.data.channel,
      recipient_phone: fam.father_phone,
      recipient_name: fam.father_name,
      student_id: st.id,
      rendered_body: renderedBody,
      status: "queued",
      credits_used: 1,
      sent_by: ctx.userId,
    });
  }

  if (inserts.length === 0) {
    return {
      error: "None of the targeted households have a registered mobile number.",
    };
  }

  const { data: createdLogs, error: insErr } = await supabase
    .from("notification_logs")
    .insert(inserts)
    .select("*");

  if (insErr) {
    return { error: insErr.message };
  }

  const insertedList = (createdLogs as NotificationLog[] | null) ?? [];

  await supabase.from("audit_logs").insert({
    tenant_id: ctx.tenant.id,
    actor_user_id: ctx.userId,
    action: "comms.announcement.queued",
    entity_type: "notification_log",
    details: {
      channel: parsed.data.channel,
      scope: parsed.data.targetScope,
      recipients: insertedList.length,
    },
  });

  if (parsed.data.dispatchNow && insertedList.length > 0) {
    const dispatchRes = await dispatchNotificationBatchRows({
      supabase,
      tenantId: ctx.tenant.id,
      actorUserId: ctx.userId,
      schoolMask: ctx.tenant.short_name || ctx.tenant.name,
      logs: insertedList,
      allowRetry: false,
    });

    revalidateCommsPaths(ctx.tenant.slug);
    if (dispatchRes.error) {
      return {
        error: `Queued ${insertedList.length} alert(s), but dispatch failed: ${dispatchRes.error}`,
      };
    }

    return {
      success: true,
      message: `Broadcast processed for ${insertedList.length} parent phone(s): ${dispatchRes.sentCount} delivered/sent, ${dispatchRes.failedCount} failed (Credits left: ${dispatchRes.smsCreditsBalance} SMS / ${dispatchRes.whatsappCreditsBalance} WA).`,
    };
  }

  revalidateCommsPaths(ctx.tenant.slug);
  return {
    success: true,
    message: `Queued ${parsed.data.channel.toUpperCase()} announcement for ${insertedList.length} parent household(s).`,
  };
}

export async function queueFeeDefaulterRemindersAction(
  slug: string,
  _prev: CommsActionState,
  formData: FormData
): Promise<CommsActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin", "accountant"],
    nextPath: "/admin/communications",
  });

  const parsed = QueueDefaulterRemindersSchema.safeParse({
    channel: formData.get("channel") || "whatsapp",
    onlyOverdue:
      formData.get("onlyOverdue") === "on" ||
      formData.get("onlyOverdue") === "true",
    classId: String(formData.get("classId") ?? "").trim() || undefined,
    dispatchNow: formData.get("dispatchNow") === "on",
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const supabase = await createSupabaseServerClient();
  const todayIso = new Date().toISOString().slice(0, 10);

  const [vouchersRes, studentsRes, classesRes, familiesRes, templateMap] =
    await Promise.all([
      supabase
        .from("fee_vouchers")
        .select(
          "id, student_id, family_id, challan_no, due_date, status, total_payable_pkr, paid_amount_pkr"
        )
        .eq("tenant_id", ctx.tenant.id)
        .in("status", ["unpaid", "partial", "overdue"]),
      supabase
        .from("students")
        .select("id, full_name, class_id, family_id, status")
        .eq("tenant_id", ctx.tenant.id),
      supabase
        .from("classes")
        .select("id, name")
        .eq("tenant_id", ctx.tenant.id),
      supabase
        .from("families")
        .select("id, father_name, father_phone")
        .eq("tenant_id", ctx.tenant.id),
      loadTenantTemplateMap(supabase, ctx.tenant.id),
    ]);

  const students =
    (studentsRes.data as Array<
      Pick<Student, "id" | "full_name" | "class_id" | "family_id" | "status">
    > | null) ?? [];
  const studentMap = new Map(students.map((s) => [s.id, s]));
  const classMap = new Map(
    ((classesRes.data ?? []) as Array<Pick<SchoolClass, "id" | "name">>).map(
      (c) => [c.id, c.name]
    )
  );
  const familyMap = new Map(
    (
      (familiesRes.data ?? []) as Array<
        Pick<Family, "id" | "father_name" | "father_phone">
      >
    ).map((f) => [f.id, f])
  );

  const openVouchers =
    (vouchersRes.data as Array<
      Pick<
        FeeVoucher,
        | "id"
        | "student_id"
        | "family_id"
        | "challan_no"
        | "due_date"
        | "status"
        | "total_payable_pkr"
        | "paid_amount_pkr"
      >
    > | null) ?? [];

  const targetVouchers = openVouchers.filter((v) => {
    const duePkr = Math.max(
      0,
      Number(v.total_payable_pkr) - Number(v.paid_amount_pkr)
    );
    if (duePkr <= 0) return false;
    if (parsed.data.onlyOverdue && v.status !== "overdue" && v.due_date >= todayIso) {
      return false;
    }
    const st = studentMap.get(v.student_id);
    if (parsed.data.classId && st?.class_id !== parsed.data.classId) {
      return false;
    }
    return true;
  });

  if (targetVouchers.length === 0) {
    return {
      error: parsed.data.onlyOverdue
        ? "No overdue fee challans found matching the selected filter."
        : "No unpaid or partial fee challans found matching the filter.",
    };
  }

  const inserts = targetVouchers
    .map((v) => {
      const st = studentMap.get(v.student_id);
      const fam = familyMap.get(v.family_id);
      if (!st || !fam?.father_phone) return null;

      const remainingDue = Math.max(
        0,
        Number(v.total_payable_pkr) - Number(v.paid_amount_pkr)
      );
      const resolved = resolveRenderedTemplate({
        templateMap,
        eventType: "fee_defaulter_reminder",
        channel: parsed.data.channel,
        vars: {
          student_name: st.full_name,
          father_name: fam.father_name,
          class_name: classMap.get(st.class_id) ?? "Class",
          amount: Math.round(remainingDue).toLocaleString("en-PK"),
          due_date: v.due_date,
          challan_no: v.challan_no,
          school_name: ctx.tenant.name,
        },
        fallbackBody: `Reminder (${v.challan_no}): ${formatPKR(remainingDue)} for ${st.full_name} was due on ${v.due_date}.`,
      });

      if (resolved.skippedDisabled) return null;

      return {
        tenant_id: ctx.tenant.id,
        event_type: "fee_defaulter_reminder" as const,
        channel: parsed.data.channel,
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

  if (inserts.length === 0) {
    return {
      error:
        "Template is disabled or target defaulters are missing father mobile numbers.",
    };
  }

  const { data: createdLogs, error: insErr } = await supabase
    .from("notification_logs")
    .insert(inserts)
    .select("*");

  if (insErr) return { error: insErr.message };

  const insertedList = (createdLogs as NotificationLog[] | null) ?? [];

  await supabase.from("audit_logs").insert({
    tenant_id: ctx.tenant.id,
    actor_user_id: ctx.userId,
    action: "comms.defaulters.queued",
    entity_type: "notification_log",
    details: {
      channel: parsed.data.channel,
      only_overdue: parsed.data.onlyOverdue,
      count: insertedList.length,
    },
  });

  if (parsed.data.dispatchNow && insertedList.length > 0) {
    const dispatchRes = await dispatchNotificationBatchRows({
      supabase,
      tenantId: ctx.tenant.id,
      actorUserId: ctx.userId,
      schoolMask: ctx.tenant.short_name || ctx.tenant.name,
      logs: insertedList,
    });
    revalidateCommsPaths(ctx.tenant.slug);
    if (dispatchRes.error) {
      return {
        error: `Queued ${insertedList.length} defaulter alert(s), dispatch failed: ${dispatchRes.error}`,
      };
    }
    return {
      success: true,
      message: `Queued & processed ${insertedList.length} fee reminder(s): ${dispatchRes.sentCount} delivered/sent, ${dispatchRes.failedCount} failed.`,
    };
  }

  revalidateCommsPaths(ctx.tenant.slug);
  return {
    success: true,
    message: `Queued ${insertedList.length} ${parsed.data.channel.toUpperCase()} fee defaulter reminder(s) ready to dispatch.`,
  };
}

export async function queueBirthdayWishesAction(
  slug: string,
  _prev: CommsActionState,
  formData: FormData
): Promise<CommsActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/communications",
  });

  const parsed = QueueBirthdayWishesSchema.safeParse({
    channel: formData.get("channel") || "whatsapp",
    targetDate:
      String(formData.get("targetDate") ?? "").trim() ||
      new Date().toISOString().slice(0, 10),
    dispatchNow: formData.get("dispatchNow") === "on",
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const supabase = await createSupabaseServerClient();
  const [studentsRes, classesRes, familiesRes, templateMap] = await Promise.all([
    supabase
      .from("students")
      .select("id, full_name, class_id, family_id, date_of_birth, status")
      .eq("tenant_id", ctx.tenant.id)
      .eq("status", "active"),
    supabase.from("classes").select("id, name").eq("tenant_id", ctx.tenant.id),
    supabase
      .from("families")
      .select("id, father_name, father_phone")
      .eq("tenant_id", ctx.tenant.id),
    loadTenantTemplateMap(supabase, ctx.tenant.id),
  ]);

  const students =
    (studentsRes.data as Array<
      Pick<
        Student,
        "id" | "full_name" | "class_id" | "family_id" | "date_of_birth" | "status"
      >
    > | null) ?? [];
  const matching = students.filter((s) =>
    isBirthdayOnMonthDay(s.date_of_birth, parsed.data.targetDate)
  );

  if (matching.length === 0) {
    return {
      error: `No active students have a birthday matching ${parsed.data.targetDate.slice(5)} (MM-DD).`,
    };
  }

  const classMap = new Map(
    ((classesRes.data ?? []) as Array<Pick<SchoolClass, "id" | "name">>).map(
      (c) => [c.id, c.name]
    )
  );
  const familyMap = new Map(
    (
      (familiesRes.data ?? []) as Array<
        Pick<Family, "id" | "father_name" | "father_phone">
      >
    ).map((f) => [f.id, f])
  );

  const inserts = matching
    .map((st) => {
      const fam = familyMap.get(st.family_id);
      if (!fam?.father_phone) return null;

      const resolved = resolveRenderedTemplate({
        templateMap,
        eventType: "student_birthday",
        channel: parsed.data.channel,
        vars: {
          student_name: st.full_name,
          father_name: fam.father_name,
          class_name: classMap.get(st.class_id) ?? "Campus",
          date: parsed.data.targetDate,
          school_name: ctx.tenant.name,
        },
        fallbackBody: `Warm birthday wishes to ${st.full_name} from ${ctx.tenant.name}!`,
      });
      if (resolved.skippedDisabled) return null;

      return {
        tenant_id: ctx.tenant.id,
        event_type: "student_birthday" as const,
        channel: parsed.data.channel,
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

  if (inserts.length === 0) {
    return {
      error:
        "Birthday template is paused or birthday students lack registered mobile numbers.",
    };
  }

  const { data: createdLogs, error: insErr } = await supabase
    .from("notification_logs")
    .insert(inserts)
    .select("*");

  if (insErr) return { error: insErr.message };
  const insertedList = (createdLogs as NotificationLog[] | null) ?? [];

  if (parsed.data.dispatchNow && insertedList.length > 0) {
    const dispatchRes = await dispatchNotificationBatchRows({
      supabase,
      tenantId: ctx.tenant.id,
      actorUserId: ctx.userId,
      schoolMask: ctx.tenant.short_name || ctx.tenant.name,
      logs: insertedList,
    });
    revalidateCommsPaths(ctx.tenant.slug);
    if (dispatchRes.error) {
      return { error: dispatchRes.error };
    }
    return {
      success: true,
      message: `Processed ${insertedList.length} birthday wish(es): ${dispatchRes.sentCount} sent, ${dispatchRes.failedCount} failed.`,
    };
  }

  revalidateCommsPaths(ctx.tenant.slug);
  return {
    success: true,
    message: `Queued ${insertedList.length} student birthday wish(es).`,
  };
}

export async function dispatchQueuedNotificationsAction(
  slug: string,
  _prev: CommsActionState,
  formData: FormData
): Promise<CommsActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin", "accountant", "teacher"],
    nextPath: "/admin/communications",
  });

  const parsed = DispatchNotificationsSchema.safeParse({
    channel: formData.get("channel") || "all",
    includeFailedRetry: formData.get("includeFailedRetry") === "on",
    limit: formData.get("limit") || 100,
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const supabase = await createSupabaseServerClient();
  const targetStatuses = parsed.data.includeFailedRetry
    ? ["queued", "failed"]
    : ["queued"];

  let query = supabase
    .from("notification_logs")
    .select("*")
    .eq("tenant_id", ctx.tenant.id)
    .in("status", targetStatuses)
    .order("created_at", { ascending: true })
    .limit(parsed.data.limit);

  if (parsed.data.channel !== "all") {
    query = query.eq("channel", parsed.data.channel);
  }

  const { data: logsData, error: fetchErr } = await query;
  if (fetchErr) {
    return { error: fetchErr.message };
  }

  const queueRows = (logsData as NotificationLog[] | null) ?? [];
  if (queueRows.length === 0) {
    return {
      error: "No queued notifications waiting to be dispatched right now.",
    };
  }

  const res = await dispatchNotificationBatchRows({
    supabase,
    tenantId: ctx.tenant.id,
    actorUserId: ctx.userId,
    schoolMask: ctx.tenant.short_name || ctx.tenant.name,
    logs: queueRows,
    allowRetry: parsed.data.includeFailedRetry,
  });

  if (res.error) {
    return { error: res.error };
  }

  revalidateCommsPaths(ctx.tenant.slug);
  return {
    success: true,
    message: `Dispatched ${queueRows.length} queued message(s): ${res.sentCount} delivered/sent, ${res.failedCount} failed. Remaining credits: ${res.smsCreditsBalance} SMS / ${res.whatsappCreditsBalance} WA.`,
  };
}

export async function saveWhatsAppIntegrationAction(
  slug: string,
  _prev: CommsActionState,
  formData: FormData
): Promise<CommsActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/communications",
  });

  const supabase = await createSupabaseServerClient();
  const { data: existingRow } = await supabase
    .from("tenant_whatsapp_configs")
    .select("encrypted_access_token, token_last4")
    .eq("tenant_id", ctx.tenant.id)
    .maybeSingle();

  const existingToken =
    (existingRow as {
      encrypted_access_token?: string | null;
      token_last4?: string | null;
    } | null) ?? null;
  const hasExistingToken = Boolean(existingToken?.encrypted_access_token);

  const rawToken = String(formData.get("accessToken") ?? "").trim();
  const rawPhone = String(formData.get("whatsappPhoneNumber") ?? "").trim();
  const rawProviderMode = String(formData.get("providerMode") || "qr_gateway");
  const resolvedProviderType =
    rawProviderMode === "meta_cloud_api" ? "cloud_api" : "qr_gateway";
  const rawAbsentTemplate = String(formData.get("absentTemplate") ?? "").trim();

  const parsed = SaveWhatsAppIntegrationSchema.safeParse({
    providerMode: rawProviderMode,
    providerType: resolvedProviderType,
    whatsappPhoneNumber: rawPhone || undefined,
    metaPhoneNumberId:
      String(formData.get("metaPhoneNumberId") ?? "").trim() || undefined,
    metaWabaId: String(formData.get("metaWabaId") ?? "").trim() || undefined,
    customGatewayUrl:
      String(formData.get("customGatewayUrl") ?? "").trim() || undefined,
    accessToken: rawToken || undefined,
    hasExistingToken,
    autoSendEnabled: formData.get("autoSendEnabled") === "on",
    autoAbsentEnabled:
      formData.has("autoAbsentEnabled")
        ? formData.get("autoAbsentEnabled") === "on"
        : formData.get("autoOnAbsent") === "on",
    absentTemplate: rawAbsentTemplate || undefined,
    autoOnAbsent:
      formData.has("autoAbsentEnabled")
        ? formData.get("autoAbsentEnabled") === "on"
        : formData.get("autoOnAbsent") === "on",
    autoOnChallan: formData.get("autoOnChallan") === "on",
    autoOnReceipt: formData.get("autoOnReceipt") === "on",
    autoOnExamPublish: formData.get("autoOnExamPublish") === "on",
    autoOnBirthday: formData.get("autoOnBirthday") === "on",
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const normalizedPhone = parsed.data.whatsappPhoneNumber
    ? normalizePkPhone(parsed.data.whatsappPhoneNumber) ??
      parsed.data.whatsappPhoneNumber
    : ctx.tenant.phone;

  const encryptedToken = rawToken
    ? encryptSecret(rawToken)
    : existingToken?.encrypted_access_token ?? null;
  const tokenLast4 = rawToken
    ? maskSecretTail(rawToken)
    : existingToken?.token_last4 ?? null;

  const upsertPayload: Record<string, unknown> = {
    tenant_id: ctx.tenant.id,
    provider_mode: parsed.data.providerMode,
    provider_type: resolvedProviderType,
    whatsapp_phone_number: normalizedPhone || null,
    meta_phone_number_id: parsed.data.metaPhoneNumberId || null,
    meta_waba_id: parsed.data.metaWabaId || null,
    custom_gateway_url: parsed.data.customGatewayUrl || null,
    encrypted_access_token: encryptedToken,
    token_last4: tokenLast4,
    auto_send_enabled: parsed.data.autoSendEnabled,
    auto_on_absent: parsed.data.autoOnAbsent,
    auto_absent_enabled: parsed.data.autoAbsentEnabled,
    auto_on_challan: parsed.data.autoOnChallan,
    auto_on_receipt: parsed.data.autoOnReceipt,
    auto_on_exam_publish: parsed.data.autoOnExamPublish,
    auto_on_birthday: parsed.data.autoOnBirthday,
    updated_by: ctx.userId,
  };

  if (parsed.data.absentTemplate) {
    upsertPayload.absent_template = parsed.data.absentTemplate;
  }

  const { error } = await supabase
    .from("tenant_whatsapp_configs")
    .upsert(upsertPayload, { onConflict: "tenant_id" });

  if (error) {
    return { error: error.message };
  }

  await supabase.from("audit_logs").insert({
    tenant_id: ctx.tenant.id,
    actor_user_id: ctx.userId,
    action: "comms.whatsapp.configured",
    entity_type: "tenant_whatsapp_config",
    details: {
      provider_mode: parsed.data.providerMode,
      whatsapp_phone_number: normalizedPhone,
      auto_send_enabled: parsed.data.autoSendEnabled,
    },
  });

  revalidateCommsPaths(ctx.tenant.slug);
  return {
    success: true,
    message: `Saved ${WHATSAPP_PROVIDER_MODE_LABELS[parsed.data.providerMode]} (${normalizedPhone || "campus default"}) — Auto-Send is ${parsed.data.autoSendEnabled ? "ON" : "PAUSED"}.`,
  };
}

export async function sendTestWhatsAppMessageAction(
  slug: string,
  _prev: CommsActionState,
  formData: FormData
): Promise<CommsActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/communications",
  });

  const parsed = SendTestWhatsAppSchema.safeParse({
    recipientPhone: formData.get("recipientPhone"),
    message: String(formData.get("message") ?? "").trim() || undefined,
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const supabase = await createSupabaseServerClient();
  const normalizedRecipient =
    normalizePkPhone(parsed.data.recipientPhone) ?? parsed.data.recipientPhone;
  const runtimeCfg = await loadTenantWhatsAppRuntimeConfig(ctx.tenant.id);
  const senderLabel = runtimeCfg?.whatsappPhoneNumber || ctx.tenant.phone || "Campus";
  const body =
    parsed.data.message ||
    `Assalam-o-Alaikum! Test automated WhatsApp alert from ${ctx.tenant.name} (Sender: ${senderLabel}).`;

  const attempt = await dispatchViaCommsProvider({
    logId: crypto.randomUUID(),
    channel: "whatsapp",
    recipientPhone: normalizedRecipient,
    renderedBody: body,
    schoolMask: ctx.tenant.short_name || ctx.tenant.name,
    eventType: "bulk_announcement",
    recipientName: "WhatsApp Test Recipient",
    tenantWhatsApp: runtimeCfg,
  });

  await supabase
    .from("tenant_whatsapp_configs")
    .upsert(
      {
        tenant_id: ctx.tenant.id,
        provider_mode: runtimeCfg?.providerMode ?? "platform_managed",
        whatsapp_phone_number: runtimeCfg?.whatsappPhoneNumber ?? ctx.tenant.phone,
        verified_at:
          attempt.status !== "failed" ? new Date().toISOString() : undefined,
        last_test_status: attempt.status,
        last_test_error: attempt.errorMessage,
        updated_by: ctx.userId,
      },
      { onConflict: "tenant_id" }
    );

  await supabase.from("notification_logs").insert({
    tenant_id: ctx.tenant.id,
    event_type: "bulk_announcement",
    channel: "whatsapp",
    recipient_phone: normalizedRecipient,
    recipient_name: "WhatsApp Integration Test",
    rendered_body: body,
    status: attempt.status,
    provider_message_id: attempt.providerMessageId,
    credits_used: 0,
    error_message: attempt.errorMessage,
    sent_by: ctx.userId,
  });

  revalidateCommsPaths(ctx.tenant.slug);
  if (attempt.status === "failed") {
    return {
      error:
        attempt.errorMessage ||
        "Test WhatsApp dispatch failed. Verify your Phone Number ID / Gateway URL and token.",
    };
  }

  return {
    success: true,
    message: `Test WhatsApp ${attempt.status} to ${normalizedRecipient} via ${attempt.mode === "live" ? "School WhatsApp API" : "Sandbox Router"} (Ref: ${attempt.providerMessageId ?? "OK"}).`,
  };
}

export async function retrySingleNotificationAction(
  slug: string,
  logId: string
): Promise<CommsActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin", "accountant", "teacher"],
    nextPath: "/admin/communications",
  });

  if (!z.uuid().safeParse(logId).success) {
    return { error: "Invalid notification log ID." };
  }

  const supabase = await createSupabaseServerClient();
  const { data: logRow, error: fetchErr } = await supabase
    .from("notification_logs")
    .select("*")
    .eq("tenant_id", ctx.tenant.id)
    .eq("id", logId)
    .maybeSingle();

  if (fetchErr || !logRow) {
    return { error: fetchErr?.message || "Notification log not found." };
  }

  const target = logRow as NotificationLog;
  if (target.status !== "failed" && target.status !== "queued") {
    return { error: "Only failed or queued alerts can be retried." };
  }

  const res = await dispatchNotificationBatchRows({
    supabase,
    tenantId: ctx.tenant.id,
    actorUserId: ctx.userId,
    schoolMask: ctx.tenant.short_name || ctx.tenant.name,
    logs: [target],
    allowRetry: true,
  });

  revalidateCommsPaths(ctx.tenant.slug);

  if (res.error) {
    return { error: res.error };
  }
  if (res.sentCount === 0) {
    return {
      error:
        "Retry failed. Ensure the school WhatsApp session is connected in Settings and try again.",
    };
  }

  return {
    success: true,
    message: `Retried message to ${target.recipient_phone} successfully.`,
  };
}

