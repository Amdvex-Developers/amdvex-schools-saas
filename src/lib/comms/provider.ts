import "server-only";
import crypto from "node:crypto";
import { sendViaTenantWhatsAppGateway } from "@/lib/comms/whatsapp-gateway";
import { getCommsProviderEnv, getWhatsAppGatewayEnv } from "@/lib/env";
import { normalizePkPhone } from "@/lib/pk-format";
import type {
  NotificationChannel,
  NotificationEvent,
  WhatsAppConnectionStatus,
  WhatsAppProviderMode,
  WhatsAppProviderType,
} from "@/types/database";

export interface TenantWhatsAppRuntimeConfig {
  tenantId: string;
  tenantSlug?: string | null;
  schoolName?: string | null;
  providerMode: WhatsAppProviderMode;
  providerType?: WhatsAppProviderType;
  connectionStatus?: WhatsAppConnectionStatus;
  connectedPhone?: string | null;
  connectedName?: string | null;
  whatsappPhoneNumber: string | null;
  metaPhoneNumberId: string | null;
  metaWabaId: string | null;
  customGatewayUrl: string | null;
  accessToken: string | null;
  autoSendEnabled: boolean;
  autoAbsentEnabled?: boolean;
  absentTemplate?: string | null;
  autoOnAbsent: boolean;
  autoOnChallan: boolean;
  autoOnReceipt: boolean;
  autoOnExamPublish: boolean;
  autoOnBirthday: boolean;
}

export interface DispatchAttemptInput {
  logId: string;
  channel: NotificationChannel;
  recipientPhone: string;
  renderedBody: string;
  schoolMask?: string | null;
  eventType?: NotificationEvent;
  recipientName?: string | null;
  tenantWhatsApp?: TenantWhatsAppRuntimeConfig | null;
}

export interface DispatchAttemptOutcome {
  logId: string;
  status: "sent" | "delivered" | "failed";
  providerMessageId: string | null;
  errorMessage: string | null;
  mode: "live" | "sandbox";
}

function makeSandboxId(channel: NotificationChannel): string {
  const token = crypto.randomBytes(4).toString("hex").toUpperCase();
  return `SBX-${channel === "whatsapp" ? "WA" : "SMS"}-${token}`;
}

async function dispatchWhatsAppMessage(
  input: DispatchAttemptInput,
  normalizedPhone: string
): Promise<DispatchAttemptOutcome> {
  const env = getCommsProviderEnv();
  const gwEnv = getWhatsAppGatewayEnv();
  const cfg = input.tenantWhatsApp;

  // 0. Per-School QR-Code Baileys Gateway (No API required)
  if (cfg?.providerMode === "qr_gateway") {
    if (gwEnv.configured) {
      const res = await sendViaTenantWhatsAppGateway({
        tenantId: cfg.tenantId,
        phone: normalizedPhone,
        message: input.renderedBody,
      });
      if (!res.success) {
        return {
          logId: input.logId,
          status: "failed",
          providerMessageId: null,
          errorMessage:
            res.error ||
            "School QR WhatsApp session is disconnected or failed to send.",
          mode: "live",
        };
      }
      return {
        logId: input.logId,
        status: "sent",
        providerMessageId: res.messageId || makeSandboxId("whatsapp"),
        errorMessage: null,
        mode: "live",
      };
    }
    return {
      logId: input.logId,
      status: "failed",
      providerMessageId: null,
      errorMessage:
        "WHATSAPP_GATEWAY_URL / WHATSAPP_GATEWAY_SECRET not configured on server.",
      mode: "live",
    };
  }

  // 1. Per-School Official Meta WhatsApp Cloud API
  if (cfg?.providerMode === "meta_cloud_api") {
    if (!cfg.metaPhoneNumberId || !cfg.accessToken) {
      return {
        logId: input.logId,
        status: "failed",
        providerMessageId: null,
        errorMessage:
          "Meta WhatsApp Phone Number ID or Access Token is missing for this campus.",
        mode: "live",
      };
    }

    try {
      const endpoint = `https://graph.facebook.com/v22.0/${encodeURIComponent(cfg.metaPhoneNumberId)}/messages`;
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cfg.accessToken}`,
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: normalizedPhone.replace(/^\+/, ""),
          type: "text",
          text: {
            preview_url: false,
            body: input.renderedBody,
          },
        }),
        signal: AbortSignal.timeout(10000),
      });

      const json = (await response.json().catch(() => null)) as {
        messages?: Array<{ id?: string }>;
        error?: { message?: string };
      } | null;

      if (!response.ok) {
        return {
          logId: input.logId,
          status: "failed",
          providerMessageId: null,
          errorMessage:
            json?.error?.message ||
            `Meta WhatsApp Cloud API responded with HTTP ${response.status}.`,
          mode: "live",
        };
      }

      return {
        logId: input.logId,
        status: "sent",
        providerMessageId: json?.messages?.[0]?.id || makeSandboxId("whatsapp"),
        errorMessage: null,
        mode: "live",
      };
    } catch (err) {
      return {
        logId: input.logId,
        status: "failed",
        providerMessageId: null,
        errorMessage:
          err instanceof Error
            ? `Meta WhatsApp Cloud API error: ${err.message}`
            : "Meta WhatsApp Cloud API timeout.",
        mode: "live",
      };
    }
  }

  // 2. Per-School Custom Gateway / QR Bridge Webhook (WaSender / Evolution / UltraMsg)
  if (cfg?.providerMode === "custom_gateway") {
    if (!cfg.customGatewayUrl) {
      return {
        logId: input.logId,
        status: "failed",
        providerMessageId: null,
        errorMessage:
          "Custom WhatsApp Gateway URL is missing for this school.",
        mode: "live",
      };
    }

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (cfg.accessToken) {
        headers.Authorization = `Bearer ${cfg.accessToken}`;
        headers["X-Api-Key"] = cfg.accessToken;
      }

      const response = await fetch(cfg.customGatewayUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({
          to: normalizedPhone,
          from: cfg.whatsappPhoneNumber,
          senderPhone: cfg.whatsappPhoneNumber,
          schoolName: cfg.schoolName ?? input.schoolMask ?? null,
          tenantSlug: cfg.tenantSlug ?? null,
          eventType: input.eventType ?? null,
          recipientName: input.recipientName ?? null,
          message: input.renderedBody,
          body: input.renderedBody,
        }),
        signal: AbortSignal.timeout(10000),
      });

      const json = (await response.json().catch(() => null)) as {
        messageId?: string;
        id?: string;
        messages?: Array<{ id?: string }>;
        error?: string | { message?: string };
      } | null;

      if (!response.ok) {
        const errMsg =
          typeof json?.error === "string"
            ? json.error
            : json?.error?.message ||
              `School WhatsApp bridge responded with HTTP ${response.status}.`;
        return {
          logId: input.logId,
          status: "failed",
          providerMessageId: null,
          errorMessage: errMsg,
          mode: "live",
        };
      }

      return {
        logId: input.logId,
        status: "delivered",
        providerMessageId:
          json?.messageId ||
          json?.messages?.[0]?.id ||
          json?.id ||
          makeSandboxId("whatsapp"),
        errorMessage: null,
        mode: "live",
      };
    } catch (err) {
      return {
        logId: input.logId,
        status: "failed",
        providerMessageId: null,
        errorMessage:
          err instanceof Error
            ? `School WhatsApp bridge error: ${err.message}`
            : "School WhatsApp bridge timeout.",
        mode: "live",
      };
    }
  }

  // 3. Platform-Managed Router or Sandbox Mode
  if (!env.whatsappConfigured || !env.whatsappApiUrl || !env.whatsappAccessToken) {
    return {
      logId: input.logId,
      status: "delivered",
      providerMessageId: makeSandboxId("whatsapp"),
      errorMessage: null,
      mode: "sandbox",
    };
  }

  try {
    const response = await fetch(env.whatsappApiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.whatsappAccessToken}`,
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: normalizedPhone.replace(/^\+/, ""),
        from_whatsapp_number: cfg?.whatsappPhoneNumber || null,
        type: "text",
        text: { body: input.renderedBody },
      }),
      signal: AbortSignal.timeout(8000),
    });

    const json = (await response.json().catch(() => null)) as {
      messages?: Array<{ id?: string }>;
      id?: string;
      error?: { message?: string };
    } | null;

    if (!response.ok) {
      return {
        logId: input.logId,
        status: "failed",
        providerMessageId: null,
        errorMessage:
          json?.error?.message ||
          `WhatsApp API responded with HTTP ${response.status}.`,
        mode: "live",
      };
    }

    return {
      logId: input.logId,
      status: "sent",
      providerMessageId:
        json?.messages?.[0]?.id || json?.id || makeSandboxId("whatsapp"),
      errorMessage: null,
      mode: "live",
    };
  } catch (err) {
    return {
      logId: input.logId,
      status: "failed",
      providerMessageId: null,
      errorMessage:
        err instanceof Error
          ? `WhatsApp gateway error: ${err.message}`
          : "WhatsApp gateway timeout.",
      mode: "live",
    };
  }
}

/**
 * Dispatches one SMS or WhatsApp message via per-tenant WhatsApp credentials,
 * platform gateway APIs, or Sandbox fallback when live keys are unset.
 */
export async function dispatchViaCommsProvider(
  input: DispatchAttemptInput
): Promise<DispatchAttemptOutcome> {
  const env = getCommsProviderEnv();
  const normalizedPhone = normalizePkPhone(input.recipientPhone);

  if (!normalizedPhone) {
    return {
      logId: input.logId,
      status: "failed",
      providerMessageId: null,
      errorMessage: `Invalid Pakistani recipient mobile number (${input.recipientPhone}).`,
      mode:
        input.channel === "whatsapp"
          ? input.tenantWhatsApp &&
            input.tenantWhatsApp.providerMode !== "platform_managed"
            ? "live"
            : env.whatsappConfigured
              ? "live"
              : "sandbox"
          : env.smsConfigured
            ? "live"
            : "sandbox",
    };
  }

  if (input.channel === "whatsapp") {
    return dispatchWhatsAppMessage(input, normalizedPhone);
  }

  // Branded SMS Channel
  if (!env.smsConfigured || !env.smsApiUrl || !env.smsApiKey) {
    return {
      logId: input.logId,
      status: "delivered",
      providerMessageId: makeSandboxId("sms"),
      errorMessage: null,
      mode: "sandbox",
    };
  }

  try {
    const sender =
      (input.schoolMask || env.smsSenderMask || "AMDVEX")
        .replace(/[^A-Za-z0-9]/g, "")
        .slice(0, 11) || "AMDVEX";

    const response = await fetch(env.smsApiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.smsApiKey}`,
      },
      body: JSON.stringify({
        to: normalizedPhone,
        sender,
        message: input.renderedBody,
      }),
      signal: AbortSignal.timeout(8000),
    });

    const json = (await response.json().catch(() => null)) as {
      messageId?: string;
      id?: string;
      error?: string;
    } | null;

    if (!response.ok) {
      return {
        logId: input.logId,
        status: "failed",
        providerMessageId: null,
        errorMessage:
          json?.error || `SMS gateway responded with HTTP ${response.status}.`,
        mode: "live",
      };
    }

    return {
      logId: input.logId,
      status: "sent",
      providerMessageId: json?.messageId || json?.id || makeSandboxId("sms"),
      errorMessage: null,
      mode: "live",
    };
  } catch (err) {
    return {
      logId: input.logId,
      status: "failed",
      providerMessageId: null,
      errorMessage:
        err instanceof Error
          ? `Branded SMS gateway error: ${err.message}`
          : "Branded SMS gateway timeout.",
      mode: "live",
    };
  }
}
