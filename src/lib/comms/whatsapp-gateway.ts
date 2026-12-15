import "server-only";
import { getWhatsAppGatewayEnv, hasServiceRoleEnv } from "@/lib/env";
import { normalizePkPhone } from "@/lib/pk-format";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "@/lib/supabase/server";
import type { WhatsAppConnectionStatus } from "@/types/database";

export interface GatewaySessionStatusPayload {
  status: WhatsAppConnectionStatus;
  qrCodeDataUrl: string | null;
  connectedPhone: string | null;
  connectedName: string | null;
  gatewayConfigured: boolean;
  error?: string;
}

export interface GatewaySendResult {
  success: boolean;
  messageId: string | null;
  error: string | null;
}

function normalizeStatus(raw: unknown): WhatsAppConnectionStatus {
  if (
    raw === "initializing" ||
    raw === "qr_ready" ||
    raw === "connected" ||
    raw === "disconnected"
  ) {
    return raw;
  }
  return "disconnected";
}

function formatConnectedPhone(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  return normalizePkPhone(raw) ?? raw.trim();
}

async function syncGatewayStateToConfig(
  tenantId: string,
  state: Pick<
    GatewaySessionStatusPayload,
    "status" | "connectedPhone" | "connectedName"
  >
) {
  try {
    const client = hasServiceRoleEnv()
      ? createSupabaseAdminClient()
      : await createSupabaseServerClient();

    const updatePayload: Record<string, unknown> = {
      tenant_id: tenantId,
      connection_status: state.status,
      connected_phone: state.connectedPhone,
      connected_name: state.connectedName,
    };

    if (state.status === "connected") {
      updatePayload.provider_mode = "qr_gateway";
      updatePayload.provider_type = "qr_gateway";
      updatePayload.verified_at = new Date().toISOString();
      if (state.connectedPhone) {
        updatePayload.whatsapp_phone_number = state.connectedPhone;
      }
    }

    await client
      .from("tenant_whatsapp_configs")
      .upsert(updatePayload, { onConflict: "tenant_id" });
  } catch {
    // Gracefully skip if schema column isn't available yet
  }
}

async function callGatewayJson<T>(
  tenantId: string,
  suffix: string,
  init: { method: "GET" | "POST"; body?: Record<string, unknown>; timeoutMs?: number }
): Promise<{ ok: boolean; data?: T; error?: string }> {
  const env = getWhatsAppGatewayEnv();
  if (!env.configured || !env.url || !env.secret) {
    return {
      ok: false,
      error:
        "WHATSAPP_GATEWAY_URL or WHATSAPP_GATEWAY_SECRET is not configured in the Next.js server environment.",
    };
  }

  const endpoint = `${env.url}/api/sessions/${encodeURIComponent(tenantId)}${suffix}`;
  try {
    const res = await fetch(endpoint, {
      method: init.method,
      headers: {
        "Content-Type": "application/json",
        "x-api-key": env.secret,
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(init.timeoutMs ?? 12000),
    });

    const json = (await res.json().catch(() => null)) as
      | (T & { error?: string; message?: string })
      | null;

    if (!res.ok || !json) {
      return {
        ok: false,
        error:
          json?.error ||
          json?.message ||
          `WhatsApp Gateway responded with HTTP ${res.status}.`,
      };
    }

    return { ok: true, data: json };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `Unable to reach WhatsApp Gateway: ${err.message}`
          : "WhatsApp Gateway connection timed out.",
    };
  }
}

export async function connectTenantWhatsAppSession(
  tenantId: string
): Promise<GatewaySessionStatusPayload> {
  const env = getWhatsAppGatewayEnv();
  const res = await callGatewayJson<{
    status?: string;
    qrCodeDataUrl?: string | null;
    connectedPhone?: string | null;
    connectedName?: string | null;
  }>(tenantId, "/connect", { method: "POST", timeoutMs: 15000 });

  if (!res.ok || !res.data) {
    return {
      status: "disconnected",
      qrCodeDataUrl: null,
      connectedPhone: null,
      connectedName: null,
      gatewayConfigured: env.configured,
      error: res.error,
    };
  }

  const payload: GatewaySessionStatusPayload = {
    status: normalizeStatus(res.data.status),
    qrCodeDataUrl: res.data.qrCodeDataUrl ?? null,
    connectedPhone: formatConnectedPhone(res.data.connectedPhone),
    connectedName: res.data.connectedName ?? null,
    gatewayConfigured: true,
  };

  await syncGatewayStateToConfig(tenantId, payload);
  return payload;
}

export async function getTenantWhatsAppSessionStatus(
  tenantId: string
): Promise<GatewaySessionStatusPayload> {
  const env = getWhatsAppGatewayEnv();
  const res = await callGatewayJson<{
    status?: string;
    qrCodeDataUrl?: string | null;
    connectedPhone?: string | null;
    connectedName?: string | null;
  }>(tenantId, "/status", { method: "GET", timeoutMs: 8000 });

  if (!res.ok || !res.data) {
    return {
      status: "disconnected",
      qrCodeDataUrl: null,
      connectedPhone: null,
      connectedName: null,
      gatewayConfigured: env.configured,
      error: res.error,
    };
  }

  const payload: GatewaySessionStatusPayload = {
    status: normalizeStatus(res.data.status),
    qrCodeDataUrl: res.data.qrCodeDataUrl ?? null,
    connectedPhone: formatConnectedPhone(res.data.connectedPhone),
    connectedName: res.data.connectedName ?? null,
    gatewayConfigured: true,
  };

  if (payload.status === "connected" || payload.status === "disconnected") {
    await syncGatewayStateToConfig(tenantId, payload);
  }
  return payload;
}

export async function disconnectTenantWhatsAppSession(
  tenantId: string
): Promise<GatewaySessionStatusPayload> {
  const env = getWhatsAppGatewayEnv();
  const res = await callGatewayJson<{ status?: string }>(
    tenantId,
    "/disconnect",
    { method: "POST", timeoutMs: 10000 }
  );

  const payload: GatewaySessionStatusPayload = {
    status: "disconnected",
    qrCodeDataUrl: null,
    connectedPhone: null,
    connectedName: null,
    gatewayConfigured: env.configured,
    error: res.ok ? undefined : res.error,
  };

  await syncGatewayStateToConfig(tenantId, payload);
  return payload;
}

export async function sendViaTenantWhatsAppGateway(params: {
  tenantId: string;
  phone: string;
  message: string;
}): Promise<GatewaySendResult> {
  const res = await callGatewayJson<{
    success?: boolean;
    messageId?: string | null;
    error?: string;
  }>(params.tenantId, "/send", {
    method: "POST",
    body: {
      phone: params.phone,
      message: params.message,
    },
    timeoutMs: 25000,
  });

  if (!res.ok || !res.data?.success) {
    return {
      success: false,
      messageId: null,
      error: res.error || res.data?.error || "Gateway failed to send message.",
    };
  }

  return {
    success: true,
    messageId: res.data.messageId ?? null,
    error: null,
  };
}
