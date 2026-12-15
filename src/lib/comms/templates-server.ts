import "server-only";
import { decryptSecret } from "@/lib/comms/crypto";
import {
  dispatchViaCommsProvider,
  type TenantWhatsAppRuntimeConfig,
} from "@/lib/comms/provider";
import {
  DEFAULT_QR_ABSENT_TEMPLATE,
  renderNotificationTemplate,
  type TemplateVariableMap,
} from "@/lib/comms/schemas";
import { hasServiceRoleEnv } from "@/lib/env";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "@/lib/supabase/server";
import { DEFAULT_NOTIFICATION_TEMPLATES } from "@/lib/super-admin/provisioning";
import type {
  NotificationChannel,
  NotificationEvent,
  NotificationLog,
  NotificationTemplate,
  TenantWhatsAppConfig,
  TenantWhatsAppSafeView,
} from "@/types/database";

export type TemplateLookupEntry = {
  bodyTemplate: string;
  isActive: boolean;
  name: string;
};

const DEFAULT_TEMPLATE_BODY_MAP = new Map<NotificationEvent, string>(
  DEFAULT_NOTIFICATION_TEMPLATES.map((t) => [t.event_type, t.body_template])
);

export type AutoEventKey =
  | "autoOnAbsent"
  | "autoOnChallan"
  | "autoOnReceipt"
  | "autoOnExamPublish"
  | "autoOnBirthday";

export function toSafeWhatsAppView(
  row: TenantWhatsAppConfig | null,
  fallbackSchoolPhone?: string | null
): TenantWhatsAppSafeView {
  if (!row) {
    return {
      providerMode: "qr_gateway",
      providerType: "qr_gateway",
      connectionStatus: "disconnected",
      connectedPhone: null,
      connectedName: null,
      whatsappPhoneNumber: fallbackSchoolPhone ?? null,
      metaPhoneNumberId: null,
      metaWabaId: null,
      customGatewayUrl: null,
      hasAccessToken: false,
      tokenLast4: null,
      autoSendEnabled: true,
      autoOnAbsent: true,
      autoAbsentEnabled: true,
      absentTemplate: DEFAULT_QR_ABSENT_TEMPLATE,
      autoOnChallan: true,
      autoOnReceipt: true,
      autoOnExamPublish: true,
      autoOnBirthday: true,
      verifiedAt: null,
      lastTestStatus: null,
      lastTestError: null,
    };
  }

  const providerType =
    row.provider_type ??
    (row.provider_mode === "meta_cloud_api" ? "cloud_api" : "qr_gateway");
  const autoAbsent = row.auto_absent_enabled ?? row.auto_on_absent;

  return {
    providerMode: row.provider_mode,
    providerType,
    connectionStatus: row.connection_status ?? "disconnected",
    connectedPhone: row.connected_phone ?? null,
    connectedName: row.connected_name ?? null,
    whatsappPhoneNumber:
      row.connected_phone ?? row.whatsapp_phone_number ?? fallbackSchoolPhone ?? null,
    metaPhoneNumberId: row.meta_phone_number_id,
    metaWabaId: row.meta_waba_id,
    customGatewayUrl: row.custom_gateway_url,
    hasAccessToken: Boolean(row.encrypted_access_token),
    tokenLast4: row.token_last4,
    autoSendEnabled: row.auto_send_enabled,
    autoOnAbsent: row.auto_on_absent,
    autoAbsentEnabled: autoAbsent,
    absentTemplate: row.absent_template?.trim() || DEFAULT_QR_ABSENT_TEMPLATE,
    autoOnChallan: row.auto_on_challan,
    autoOnReceipt: row.auto_on_receipt,
    autoOnExamPublish: row.auto_on_exam_publish,
    autoOnBirthday: row.auto_on_birthday,
    verifiedAt: row.verified_at,
    lastTestStatus: row.last_test_status,
    lastTestError: row.last_test_error,
  };
}

export async function loadTenantWhatsAppRuntimeConfig(
  tenantId: string
): Promise<TenantWhatsAppRuntimeConfig | null> {
  const client = hasServiceRoleEnv()
    ? createSupabaseAdminClient()
    : await createSupabaseServerClient();

  const [cfgRes, tenantRes] = await Promise.all([
    client
      .from("tenant_whatsapp_configs")
      .select("*")
      .eq("tenant_id", tenantId)
      .maybeSingle(),
    client
      .from("tenants")
      .select("slug, name, phone")
      .eq("id", tenantId)
      .maybeSingle(),
  ]);

  const row = (cfgRes.data as TenantWhatsAppConfig | null) ?? null;
  const tenantInfo = tenantRes.data as {
    slug?: string;
    name?: string;
    phone?: string | null;
  } | null;

  if (!row) {
    return {
      tenantId,
      tenantSlug: tenantInfo?.slug ?? null,
      schoolName: tenantInfo?.name ?? null,
      providerMode: "qr_gateway",
      providerType: "qr_gateway",
      connectionStatus: "disconnected",
      connectedPhone: null,
      connectedName: null,
      whatsappPhoneNumber: tenantInfo?.phone ?? null,
      metaPhoneNumberId: null,
      metaWabaId: null,
      customGatewayUrl: null,
      accessToken: null,
      autoSendEnabled: true,
      autoAbsentEnabled: true,
      absentTemplate: DEFAULT_QR_ABSENT_TEMPLATE,
      autoOnAbsent: true,
      autoOnChallan: true,
      autoOnReceipt: true,
      autoOnExamPublish: true,
      autoOnBirthday: true,
    };
  }

  return {
    tenantId,
    tenantSlug: tenantInfo?.slug ?? null,
    schoolName: tenantInfo?.name ?? null,
    providerMode: row.provider_mode,
    providerType:
      row.provider_type ??
      (row.provider_mode === "meta_cloud_api" ? "cloud_api" : "qr_gateway"),
    connectionStatus: row.connection_status ?? "disconnected",
    connectedPhone: row.connected_phone ?? null,
    connectedName: row.connected_name ?? null,
    whatsappPhoneNumber:
      row.connected_phone ?? row.whatsapp_phone_number ?? tenantInfo?.phone ?? null,
    metaPhoneNumberId: row.meta_phone_number_id,
    metaWabaId: row.meta_waba_id,
    customGatewayUrl: row.custom_gateway_url,
    accessToken: decryptSecret(row.encrypted_access_token),
    autoSendEnabled: row.auto_send_enabled,
    autoAbsentEnabled: row.auto_absent_enabled ?? row.auto_on_absent,
    absentTemplate: row.absent_template?.trim() || DEFAULT_QR_ABSENT_TEMPLATE,
    autoOnAbsent: row.auto_on_absent,
    autoOnChallan: row.auto_on_challan,
    autoOnReceipt: row.auto_on_receipt,
    autoOnExamPublish: row.auto_on_exam_publish,
    autoOnBirthday: row.auto_on_birthday,
  };
}

export function shouldAutoDispatchWhatsApp(
  cfg: TenantWhatsAppRuntimeConfig | null,
  eventKey?: AutoEventKey
): boolean {
  if (!cfg || !cfg.autoSendEnabled) return false;
  if (eventKey === "autoOnAbsent") {
    return Boolean(cfg.autoAbsentEnabled ?? cfg.autoOnAbsent);
  }
  if (!eventKey) return true;
  return Boolean(cfg[eventKey]);
}

export async function loadTenantTemplateMap(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  tenantId: string
): Promise<Map<string, TemplateLookupEntry>> {
  const { data } = await supabase
    .from("notification_templates")
    .select("event_type, channel, name, body_template, is_active")
    .eq("tenant_id", tenantId);

  const map = new Map<string, TemplateLookupEntry>();
  for (const row of (data as Array<
    Pick<
      NotificationTemplate,
      "event_type" | "channel" | "name" | "body_template" | "is_active"
    >
  > | null) ?? []) {
    map.set(`${row.event_type}:${row.channel}`, {
      bodyTemplate: row.body_template,
      isActive: row.is_active,
      name: row.name,
    });
  }
  return map;
}

export function resolveRenderedTemplate(params: {
  templateMap: Map<string, TemplateLookupEntry>;
  eventType: NotificationEvent;
  channel: NotificationChannel;
  vars: TemplateVariableMap;
  fallbackBody?: string;
}): { skippedDisabled: boolean; body: string } {
  const custom = params.templateMap.get(
    `${params.eventType}:${params.channel}`
  );
  if (custom && !custom.isActive) {
    return { skippedDisabled: true, body: "" };
  }

  const rawTemplate =
    custom?.bodyTemplate ??
    DEFAULT_TEMPLATE_BODY_MAP.get(params.eventType) ??
    params.fallbackBody ??
    "Notice for {student_name}: {message}";

  return {
    skippedDisabled: false,
    body: renderNotificationTemplate(rawTemplate, params.vars),
  };
}

export interface BatchDispatchResult {
  sentCount: number;
  failedCount: number;
  smsCreditsBalance: number;
  whatsappCreditsBalance: number;
  error?: string;
}

export async function dispatchNotificationBatchRows(params: {
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
  tenantId: string;
  actorUserId: string | null;
  schoolMask?: string | null;
  logs: NotificationLog[];
  allowRetry?: boolean;
}): Promise<BatchDispatchResult> {
  if (params.logs.length === 0) {
    return {
      sentCount: 0,
      failedCount: 0,
      smsCreditsBalance: 0,
      whatsappCreditsBalance: 0,
    };
  }

  const [{ data: tenantRow, error: tenantErr }, tenantWhatsApp] =
    await Promise.all([
      params.supabase
        .from("tenants")
        .select("sms_credits_balance, whatsapp_credits_balance")
        .eq("id", params.tenantId)
        .maybeSingle(),
      loadTenantWhatsAppRuntimeConfig(params.tenantId),
    ]);

  if (tenantErr || !tenantRow) {
    return {
      sentCount: 0,
      failedCount: 0,
      smsCreditsBalance: 0,
      whatsappCreditsBalance: 0,
      error: tenantErr?.message || "Campus record not found.",
    };
  }

  let availableSms = Number(tenantRow.sms_credits_balance ?? 0);
  let availableWa = Number(tenantRow.whatsapp_credits_balance ?? 0);

  const rpcPayload: Array<{
    log_id: string;
    status: "sent" | "delivered" | "failed";
    provider_message_id: string | null;
    error_message: string | null;
    allow_retry: boolean;
  }> = [];

  for (const log of params.logs) {
    const cost = Math.max(0, Number(log.credits_used ?? 1));
    const hasBalance =
      cost === 0
        ? true
        : log.channel === "sms"
          ? availableSms >= cost
          : availableWa >= cost;

    if (!hasBalance) {
      rpcPayload.push({
        log_id: log.id,
        status: "failed",
        provider_message_id: null,
        error_message:
          log.channel === "sms"
            ? "Insufficient SMS credits balance. Top up SMS quota in Super Admin."
            : "Insufficient WhatsApp credits balance. Top up WhatsApp quota in Super Admin.",
        allow_retry: Boolean(params.allowRetry),
      });
      continue;
    }

    const attempt = await dispatchViaCommsProvider({
      logId: log.id,
      channel: log.channel,
      recipientPhone: log.recipient_phone,
      renderedBody: log.rendered_body,
      schoolMask: params.schoolMask,
      eventType: log.event_type,
      recipientName: log.recipient_name,
      tenantWhatsApp,
    });

    if (attempt.status === "sent" || attempt.status === "delivered") {
      if (log.channel === "sms") {
        availableSms -= cost;
      } else {
        availableWa -= cost;
      }
    }

    rpcPayload.push({
      log_id: log.id,
      status: attempt.status,
      provider_message_id: attempt.providerMessageId,
      error_message: attempt.errorMessage,
      allow_retry: Boolean(params.allowRetry),
    });
  }

  const { data: rpcRows, error: rpcErr } = await params.supabase.rpc(
    "finalize_notification_dispatch",
    {
      p_tenant_id: params.tenantId,
      p_actor_id: params.actorUserId,
      p_results: rpcPayload,
    }
  );

  if (rpcErr) {
    return {
      sentCount: 0,
      failedCount: 0,
      smsCreditsBalance: availableSms,
      whatsappCreditsBalance: availableWa,
      error: rpcErr.message,
    };
  }

  const summary = Array.isArray(rpcRows)
    ? (rpcRows[0] as
      | {
        sent_count?: number;
        failed_count?: number;
        sms_credits_balance?: number;
        whatsapp_credits_balance?: number;
      }
      | undefined)
    : undefined;

  return {
    sentCount: Number(summary?.sent_count ?? 0),
    failedCount: Number(summary?.failed_count ?? 0),
    smsCreditsBalance: Number(summary?.sms_credits_balance ?? availableSms),
    whatsappCreditsBalance: Number(
      summary?.whatsapp_credits_balance ?? availableWa
    ),
  };
}

export async function autoDispatchInsertedLogsIfEnabled(params: {
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
  tenantId: string;
  actorUserId: string;
  schoolMask?: string | null;
  insertedLogs: NotificationLog[];
  eventKey: AutoEventKey;
}): Promise<BatchDispatchResult | null> {
  const waLogs = params.insertedLogs.filter(
    (l) => l.status === "queued" && l.channel === "whatsapp"
  );
  if (waLogs.length === 0) return null;

  const waCfg = await loadTenantWhatsAppRuntimeConfig(params.tenantId);
  if (!shouldAutoDispatchWhatsApp(waCfg, params.eventKey)) {
    return null;
  }

  return dispatchNotificationBatchRows({
    supabase: params.supabase,
    tenantId: params.tenantId,
    actorUserId: params.actorUserId,
    schoolMask: params.schoolMask,
    logs: waLogs,
    allowRetry: false,
  });
}
