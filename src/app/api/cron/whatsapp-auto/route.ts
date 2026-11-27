import { NextResponse, type NextRequest } from "next/server";
import { isBirthdayOnMonthDay } from "@/lib/comms/schemas";
import {
  dispatchNotificationBatchRows,
  loadTenantTemplateMap,
  resolveRenderedTemplate,
} from "@/lib/comms/templates-server";
import { hasServiceRoleEnv } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import type {
  Family,
  NotificationLog,
  SchoolClass,
  Student,
  Tenant,
  TenantWhatsAppConfig,
} from "@/types/database";

function verifyCronAuthorized(request: NextRequest): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) return true;
  const authHeader = request.headers.get("authorization") ?? "";
  const querySecret = request.nextUrl.searchParams.get("secret") ?? "";
  return authHeader === `Bearer ${cronSecret}` || querySecret === cronSecret;
}

async function runAutomatedWhatsAppSweep() {
  const admin = createSupabaseAdminClient();
  const todayIso = new Date().toISOString().slice(0, 10);
  const todayStartIso = `${todayIso}T00:00:00.000Z`;

  const { data: configsData } = await admin
    .from("tenant_whatsapp_configs")
    .select("tenant_id, auto_send_enabled, auto_on_birthday")
    .eq("auto_send_enabled", true);

  const activeConfigs =
    (configsData as Array<
      Pick<TenantWhatsAppConfig, "tenant_id" | "auto_send_enabled" | "auto_on_birthday">
    > | null) ?? [];

  if (activeConfigs.length === 0) {
    return { campusesProcessed: 0, birthdaysQueued: 0, messagesDispatched: 0 };
  }

  const tenantIds = activeConfigs.map((c) => c.tenant_id);
  const { data: tenantsData } = await admin
    .from("tenants")
    .select("id, slug, name, short_name, status")
    .in("id", tenantIds)
    .in("status", ["active", "trial"]);

  const activeTenants =
    (tenantsData as Array<
      Pick<Tenant, "id" | "slug" | "name" | "short_name" | "status">
    > | null) ?? [];
  const cfgMap = new Map(activeConfigs.map((c) => [c.tenant_id, c]));

  let birthdaysQueued = 0;
  let messagesDispatched = 0;

  for (const tenant of activeTenants) {
    const cfg = cfgMap.get(tenant.id);
    if (!cfg) continue;

    // 1. Auto-queue today's student birthdays if enabled & not already sent today
    if (cfg.auto_on_birthday) {
      const [studentsRes, classesRes, familiesRes, templateMap, existingBdayRes] =
        await Promise.all([
          admin
            .from("students")
            .select("id, full_name, class_id, family_id, date_of_birth, status")
            .eq("tenant_id", tenant.id)
            .eq("status", "active"),
          admin.from("classes").select("id, name").eq("tenant_id", tenant.id),
          admin
            .from("families")
            .select("id, father_name, father_phone")
            .eq("tenant_id", tenant.id),
          loadTenantTemplateMap(admin, tenant.id),
          admin
            .from("notification_logs")
            .select("student_id")
            .eq("tenant_id", tenant.id)
            .eq("event_type", "student_birthday")
            .gte("created_at", todayStartIso),
        ]);

      const alreadyWishedIds = new Set(
        ((existingBdayRes.data ?? []) as Array<{ student_id: string | null }>)
          .map((r) => r.student_id)
          .filter((id): id is string => Boolean(id))
      );

      const students =
        (studentsRes.data as Array<
          Pick<
            Student,
            "id" | "full_name" | "class_id" | "family_id" | "date_of_birth" | "status"
          >
        > | null) ?? [];
      const bdayStudents = students.filter(
        (s) =>
          !alreadyWishedIds.has(s.id) &&
          isBirthdayOnMonthDay(s.date_of_birth, todayIso)
      );

      if (bdayStudents.length > 0) {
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

        const inserts = bdayStudents
          .map((st) => {
            const fam = familyMap.get(st.family_id);
            if (!fam?.father_phone) return null;
            const resolved = resolveRenderedTemplate({
              templateMap,
              eventType: "student_birthday",
              channel: "whatsapp",
              vars: {
                student_name: st.full_name,
                father_name: fam.father_name,
                class_name: classMap.get(st.class_id) ?? "Campus",
                date: todayIso,
                school_name: tenant.name,
              },
              fallbackBody: `Warm birthday wishes to ${st.full_name} from ${tenant.name}!`,
            });
            if (resolved.skippedDisabled) return null;
            return {
              tenant_id: tenant.id,
              event_type: "student_birthday" as const,
              channel: "whatsapp" as const,
              recipient_phone: fam.father_phone,
              recipient_name: fam.father_name,
              student_id: st.id,
              rendered_body: resolved.body,
              status: "queued" as const,
              credits_used: 1,
            };
          })
          .filter((x): x is NonNullable<typeof x> => x !== null);

        if (inserts.length > 0) {
          const { error: insErr } = await admin
            .from("notification_logs")
            .insert(inserts);
          if (!insErr) {
            birthdaysQueued += inserts.length;
          }
        }
      }
    }

    // 2. Flush pending queued WhatsApp messages for this automated campus
    const { data: pendingLogs } = await admin
      .from("notification_logs")
      .select("*")
      .eq("tenant_id", tenant.id)
      .eq("channel", "whatsapp")
      .eq("status", "queued")
      .order("created_at", { ascending: true })
      .limit(100);

    const rows = (pendingLogs as NotificationLog[] | null) ?? [];
    if (rows.length > 0) {
      const res = await dispatchNotificationBatchRows({
        supabase: admin,
        tenantId: tenant.id,
        actorUserId: rows[0]?.sent_by || null,
        schoolMask: tenant.short_name || tenant.name,
        logs: rows,
      });
      messagesDispatched += res.sentCount;
    }
  }

  return {
    campusesProcessed: activeTenants.length,
    birthdaysQueued,
    messagesDispatched,
  };
}

export async function GET(request: NextRequest) {
  if (!hasServiceRoleEnv()) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY is required for automated cron runs." },
      { status: 503 }
    );
  }
  if (!verifyCronAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized cron token." }, { status: 401 });
  }

  const summary = await runAutomatedWhatsAppSweep();
  return NextResponse.json({ ok: true, ...summary });
}

export async function POST(request: NextRequest) {
  return GET(request);
}
