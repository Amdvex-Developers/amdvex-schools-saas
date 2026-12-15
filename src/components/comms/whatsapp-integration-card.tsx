"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Loader2,
  MessageSquareCode,
  QrCode,
  RefreshCw,
  Send,
  Smartphone,
  Unplug,
  Zap,
} from "lucide-react";
import { SchoolActionFeedback } from "@/components/school-admin/action-feedback";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  saveWhatsAppIntegrationAction,
  sendTestWhatsAppMessageAction,
  type CommsActionState,
} from "@/lib/comms/actions";
import {
  ABSENT_TEMPLATE_PLACEHOLDERS,
  DEFAULT_QR_ABSENT_TEMPLATE,
  WHATSAPP_PROVIDER_MODE_LABELS,
  renderNotificationTemplate,
} from "@/lib/comms/schemas";
import { usePreservedAction } from "@/lib/use-preserved-action";
import type {
  TenantWhatsAppSafeView,
  WhatsAppConnectionStatus,
  WhatsAppProviderMode,
} from "@/types/database";

const INITIAL_STATE: CommsActionState = {};

interface GatewayPollPayload {
  status: WhatsAppConnectionStatus;
  qrCodeDataUrl: string | null;
  connectedPhone: string | null;
  connectedName: string | null;
  gatewayConfigured?: boolean;
  error?: string;
}

export function WhatsAppIntegrationCard({
  id,
  slug,
  schoolName,
  schoolPhone,
  config,
}: {
  id?: string;
  slug: string;
  schoolName?: string;
  schoolPhone: string | null;
  config: TenantWhatsAppSafeView;
}) {
  const [mode, setMode] = useState<WhatsAppProviderMode>(config.providerMode);
  const [autoAbsentEnabled, setAutoAbsentEnabled] = useState<boolean>(
    config.autoAbsentEnabled
  );
  const [absentTemplate, setAbsentTemplate] = useState<string>(
    config.absentTemplate || DEFAULT_QR_ABSENT_TEMPLATE
  );
  const templateRef = useRef<HTMLTextAreaElement>(null);

  // Live QR Gateway session state
  const [qrStatus, setQrStatus] = useState<WhatsAppConnectionStatus>(
    config.connectionStatus
  );
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string | null>(null);
  const [connectedPhone, setConnectedPhone] = useState<string | null>(
    config.connectedPhone
  );
  const [connectedName, setConnectedName] = useState<string | null>(
    config.connectedName
  );
  const [qrLoading, setQrLoading] = useState(false);
  const [qrError, setQrError] = useState<string | null>(null);
  const [qrTestPhone, setQrTestPhone] = useState(schoolPhone ?? "");
  const [qrTestMessage, setQrTestMessage] = useState("");
  const [qrTestSending, setQrTestSending] = useState(false);
  const [qrTestResult, setQrTestResult] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const saveAction = saveWhatsAppIntegrationAction.bind(null, slug);
  const {
    formRef: saveFormRef,
    state: saveState,
    pending: savePending,
    handleSubmit: handleSaveSubmit,
  } = usePreservedAction(saveAction, INITIAL_STATE);

  const testAction = sendTestWhatsAppMessageAction.bind(null, slug);
  const {
    formRef: testFormRef,
    state: testState,
    pending: testPending,
    handleSubmit: handleTestSubmit,
  } = usePreservedAction(testAction, INITIAL_STATE);

  const applyGatewayStatus = useCallback((data: GatewayPollPayload) => {
    setQrStatus(data.status);
    setQrCodeDataUrl(data.qrCodeDataUrl ?? null);
    setConnectedPhone(data.connectedPhone ?? null);
    setConnectedName(data.connectedName ?? null);
    if (data.error) {
      setQrError(data.error);
    } else if (data.status === "connected" || data.status === "qr_ready") {
      setQrError(null);
    }
  }, []);

  const fetchSessionStatus = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/whatsapp/session?slug=${encodeURIComponent(slug)}`,
        { cache: "no-store" }
      );
      const json = (await res.json()) as GatewayPollPayload;
      applyGatewayStatus(json);
    } catch {
      // Keep UI state quiet on transient network checks during polling
    }
  }, [slug, applyGatewayStatus]);

  // Load initial QR gateway status once when QR mode is active
  useEffect(() => {
    if (mode !== "qr_gateway") return;
    let cancelled = false;
    fetch(`/api/whatsapp/session?slug=${encodeURIComponent(slug)}`, {
      cache: "no-store",
    })
      .then((res) => res.json() as Promise<GatewayPollPayload>)
      .then((json) => {
        if (!cancelled) applyGatewayStatus(json);
      })
      .catch(() => {
        // Keep UI state quiet on initial status probe
      });
    return () => {
      cancelled = true;
    };
  }, [mode, slug, applyGatewayStatus]);

  // Poll every 3 seconds while awaiting QR scan / initializing
  useEffect(() => {
    if (
      mode !== "qr_gateway" ||
      (qrStatus !== "initializing" && qrStatus !== "qr_ready")
    ) {
      return;
    }
    const timer = setInterval(() => {
      void fetchSessionStatus();
    }, 3000);
    return () => clearInterval(timer);
  }, [mode, qrStatus, fetchSessionStatus]);

  async function handleConnectQr() {
    setQrLoading(true);
    setQrError(null);
    setQrTestResult(null);
    try {
      const res = await fetch("/api/whatsapp/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, action: "connect" }),
      });
      const json = (await res.json()) as GatewayPollPayload;
      applyGatewayStatus(json);
    } catch (err) {
      setQrError(
        err instanceof Error
          ? err.message
          : "Could not contact the WhatsApp Gateway service."
      );
    } finally {
      setQrLoading(false);
    }
  }

  async function handleDisconnectQr() {
    setQrLoading(true);
    setQrError(null);
    setQrTestResult(null);
    try {
      const res = await fetch("/api/whatsapp/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, action: "disconnect" }),
      });
      const json = (await res.json()) as GatewayPollPayload;
      applyGatewayStatus(json);
    } catch (err) {
      setQrError(
        err instanceof Error ? err.message : "Failed to disconnect WhatsApp."
      );
    } finally {
      setQrLoading(false);
    }
  }

  async function handleSendQrTest() {
    if (!qrTestPhone.trim()) {
      setQrTestResult({
        ok: false,
        text: "Enter a mobile number (e.g., 0300-1234567).",
      });
      return;
    }
    setQrTestSending(true);
    setQrTestResult(null);
    try {
      const res = await fetch("/api/whatsapp/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug,
          action: "test",
          phone: qrTestPhone.trim(),
          message: qrTestMessage.trim() || undefined,
        }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        messageId?: string | null;
        error?: string;
      };
      if (!res.ok || !json.success) {
        setQrTestResult({
          ok: false,
          text: json.error || "Failed to send test WhatsApp message.",
        });
      } else {
        setQrTestResult({
          ok: true,
          text: `Test WhatsApp sent! (Message ID: ${json.messageId ?? "Queued"})`,
        });
      }
    } catch (err) {
      setQrTestResult({
        ok: false,
        text:
          err instanceof Error
            ? err.message
            : "Test message request failed.",
      });
    } finally {
      setQrTestSending(false);
    }
  }

  function insertTemplateToken(token: string) {
    const el = templateRef.current;
    if (!el) {
      setAbsentTemplate((prev) => `${prev} ${token}`.trim());
      return;
    }
    const start = el.selectionStart ?? absentTemplate.length;
    const end = el.selectionEnd ?? absentTemplate.length;
    const updated =
      absentTemplate.slice(0, start) + token + absentTemplate.slice(end);
    setAbsentTemplate(updated);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + token.length;
      el.setSelectionRange(pos, pos);
    });
  }

  const templatePreview = renderNotificationTemplate(
    absentTemplate || DEFAULT_QR_ABSENT_TEMPLATE,
    {
      student_name: "Bilal Ahmed",
      father_name: "Muhammad Tariq",
      class_name: "Class 5",
      section: "A",
      date: new Date().toISOString().slice(0, 10),
      school_name: schoolName || "Your School Campus",
    }
  );

  return (
    <div id={id} className="grid gap-6 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <MessageSquareCode className="h-4 w-4 text-primary" />
                School WhatsApp Integration &amp; Absent Alert Automation
              </CardTitle>
              <CardDescription className="text-xs">
                Connect your campus WhatsApp by scanning a QR code (No API
                required) or use Official Meta Cloud API so parents get automatic
                absent &amp; fee alerts.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              {mode === "qr_gateway" ? (
                <Badge
                  variant={
                    qrStatus === "connected"
                      ? "success"
                      : qrStatus === "qr_ready" || qrStatus === "initializing"
                        ? "warning"
                        : "secondary"
                  }
                >
                  {qrStatus === "connected"
                    ? "Connected"
                    : qrStatus === "qr_ready"
                      ? "Scan QR Code"
                      : qrStatus === "initializing"
                        ? "Connecting..."
                        : "Disconnected"}
                </Badge>
              ) : null}
              <Badge variant={autoAbsentEnabled ? "success" : "warning"}>
                <Zap className="mr-1 h-3 w-3" />
                {autoAbsentEnabled ? "Absent Alerts ON" : "Absent Alerts OFF"}
              </Badge>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Quick Mode Switcher so QR Code Scan is always visible & 1-click */}
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">
              Select WhatsApp Connection Mode:
            </p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {(
                [
                  {
                    value: "qr_gateway",
                    label: "QR Code Scan (No API)",
                    hint: "Link phone in 15s",
                  },
                  {
                    value: "meta_cloud_api",
                    label: "Meta Cloud API",
                    hint: "Official Graph API",
                  },
                  {
                    value: "custom_gateway",
                    label: "Custom Bridge",
                    hint: "Webhook URL",
                  },
                  {
                    value: "platform_managed",
                    label: "Platform Router",
                    hint: "Shared fallback",
                  },
                ] as const
              ).map((opt) => {
                const active = mode === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setMode(opt.value)}
                    className={`flex flex-col items-start rounded-lg border px-3 py-2 text-left transition-colors cursor-pointer ${
                      active
                        ? "border-primary bg-primary/10 text-foreground"
                        : "border-border bg-card text-muted-foreground hover:border-primary/50 hover:text-foreground"
                    }`}
                  >
                    <span className="text-xs font-semibold">{opt.label}</span>
                    <span className="text-[11px] opacity-80">{opt.hint}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* QR Code Scanner Live Card when mode is qr_gateway */}
          {mode === "qr_gateway" ? (
            <div className="rounded-xl border border-border bg-secondary/20 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <QrCode className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-foreground">
                      WhatsApp Web Link (QR Code Scan — No API)
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Isolated multi-tenant Baileys session dedicated strictly to{" "}
                      <span className="font-mono">{slug}</span>.
                    </p>
                  </div>
                </div>

                {qrStatus === "connected" ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={qrLoading}
                    onClick={handleDisconnectQr}
                    className="text-destructive hover:text-destructive"
                  >
                    <Unplug className="h-3.5 w-3.5" />
                    {qrLoading ? "Disconnecting..." : "Disconnect"}
                  </Button>
                ) : (
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      disabled={qrLoading}
                      onClick={handleConnectQr}
                    >
                      {qrLoading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <QrCode className="h-3.5 w-3.5" />
                      )}
                      {qrStatus === "qr_ready"
                        ? "Refresh QR Code"
                        : "Generate QR Code / Connect WhatsApp"}
                    </Button>
                    {(qrStatus === "initializing" || qrStatus === "qr_ready") ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void fetchSessionStatus()}
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                      </Button>
                    ) : null}
                  </div>
                )}
              </div>

              {qrError ? (
                <Alert variant="destructive">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <p className="text-xs">{qrError}</p>
                </Alert>
              ) : null}

              {qrStatus === "connected" ? (
                <div className="space-y-4 rounded-lg border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900 dark:bg-emerald-950/30">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                      <div>
                        <p className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                          Campus WhatsApp Connected
                        </p>
                        <p className="font-mono text-xs text-emerald-800 dark:text-emerald-300">
                          {connectedPhone || config.whatsappPhoneNumber || "Linked Device"}
                          {connectedName ? ` (${connectedName})` : ""}
                        </p>
                      </div>
                    </div>
                    <Badge variant="success">Connected</Badge>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] pt-2 border-t border-emerald-200/80 dark:border-emerald-900">
                    <Input
                      value={qrTestPhone}
                      onChange={(e) => setQrTestPhone(e.target.value)}
                      placeholder="Test phone e.g. 0300-1234567"
                      className="h-9 bg-background text-xs font-mono"
                    />
                    <Input
                      value={qrTestMessage}
                      onChange={(e) => setQrTestMessage(e.target.value)}
                      placeholder="Optional test message..."
                      className="h-9 bg-background text-xs"
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={qrTestSending}
                      onClick={handleSendQrTest}
                    >
                      <Send className="h-3.5 w-3.5" />
                      {qrTestSending ? "Sending..." : "Send Test Message"}
                    </Button>
                  </div>

                  {qrTestResult ? (
                    <p
                      className={`text-xs font-medium ${
                        qrTestResult.ok ? "text-emerald-700" : "text-destructive"
                      }`}
                    >
                      {qrTestResult.text}
                    </p>
                  ) : null}
                </div>
              ) : qrStatus === "qr_ready" && qrCodeDataUrl ? (
                <div className="flex flex-col items-center gap-4 rounded-lg border border-border bg-background p-5 sm:flex-row">
                  <div className="shrink-0 rounded-xl border border-border bg-white p-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={qrCodeDataUrl}
                      alt="WhatsApp Linked Devices QR Code"
                      width={200}
                      height={200}
                      className="h-48 w-48 object-contain"
                    />
                  </div>
                  <div className="space-y-2 text-xs text-muted-foreground">
                    <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                      <Smartphone className="h-4 w-4 text-primary" />
                      Scan QR Code on School Phone
                    </p>
                    <ol className="list-decimal space-y-1 pl-4">
                      <li>Open <strong>WhatsApp</strong> on your school mobile phone.</li>
                      <li>
                        Go to <strong>Menu (⋮) / Settings</strong> →{" "}
                        <strong>Linked Devices</strong>.
                      </li>
                      <li>
                        Tap <strong>Link a Device</strong> and point your camera
                        at this QR code.
                      </li>
                    </ol>
                    <p className="flex items-center gap-1.5 pt-1 text-[11px] text-primary">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      Checking connection status automatically every 3 seconds...
                    </p>
                  </div>
                </div>
              ) : qrStatus === "initializing" ? (
                <div className="flex items-center gap-2 rounded-lg border border-border bg-background p-4 text-xs text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  Initializing WhatsApp Web socket and requesting fresh QR code...
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  No WhatsApp phone is currently linked. Click{" "}
                  <strong>Generate QR Code / Connect WhatsApp</strong> above to link
                  the school&apos;s WhatsApp number in under 15 seconds.
                </p>
              )}
            </div>
          ) : null}

          <form
            ref={saveFormRef}
            onSubmit={handleSaveSubmit}
            className="space-y-5"
          >
            <SchoolActionFeedback state={saveState} />

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="cfg-waMode">Connection Method</Label>
                <Select
                  id="cfg-waMode"
                  name="providerMode"
                  value={mode}
                  onChange={(e) =>
                    setMode(e.target.value as WhatsAppProviderMode)
                  }
                >
                  <option value="qr_gateway">
                    {WHATSAPP_PROVIDER_MODE_LABELS.qr_gateway}
                  </option>
                  <option value="meta_cloud_api">
                    {WHATSAPP_PROVIDER_MODE_LABELS.meta_cloud_api}
                  </option>
                  <option value="custom_gateway">
                    {WHATSAPP_PROVIDER_MODE_LABELS.custom_gateway}
                  </option>
                  <option value="platform_managed">
                    {WHATSAPP_PROVIDER_MODE_LABELS.platform_managed}
                  </option>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="cfg-waNumber">
                  School WhatsApp Sender Number
                </Label>
                <Input
                  id="cfg-waNumber"
                  name="whatsappPhoneNumber"
                  defaultValue={
                    connectedPhone ??
                    config.whatsappPhoneNumber ??
                    schoolPhone ??
                    ""
                  }
                  placeholder="0300-1234567"
                  className="font-mono"
                />
              </div>

              {mode === "meta_cloud_api" ? (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor="cfg-phoneId">Meta Phone Number ID</Label>
                    <Input
                      id="cfg-phoneId"
                      name="metaPhoneNumberId"
                      defaultValue={config.metaPhoneNumberId ?? ""}
                      placeholder="e.g. 549201928374651"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="cfg-wabaId">Meta WABA ID (Optional)</Label>
                    <Input
                      id="cfg-wabaId"
                      name="metaWabaId"
                      defaultValue={config.metaWabaId ?? ""}
                      placeholder="e.g. 382910475612093"
                    />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="cfg-token">
                      Meta Permanent Access Token{" "}
                      {config.hasAccessToken
                        ? `(Saved ending in ••••${config.tokenLast4 ?? ""})`
                        : ""}
                    </Label>
                    <Input
                      id="cfg-token"
                      name="accessToken"
                      type="password"
                      placeholder={
                        config.hasAccessToken
                          ? "Leave blank to keep existing encrypted token"
                          : "Paste Meta permanent access token"
                      }
                      required={!config.hasAccessToken}
                    />
                  </div>
                </>
              ) : null}

              {mode === "custom_gateway" ? (
                <>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="cfg-gwUrl">
                      WhatsApp Web / Bridge Webhook Endpoint URL
                    </Label>
                    <Input
                      id="cfg-gwUrl"
                      name="customGatewayUrl"
                      type="url"
                      defaultValue={config.customGatewayUrl ?? ""}
                      placeholder="https://your-whatsapp-bridge.example.com/send"
                      required
                    />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="cfg-gwToken">
                      Bridge API Key / Bearer Token{" "}
                      {config.hasAccessToken
                        ? `(Saved ending in ••••${config.tokenLast4 ?? ""})`
                        : "(Optional)"}
                    </Label>
                    <Input
                      id="cfg-gwToken"
                      name="accessToken"
                      type="password"
                      placeholder={
                        config.hasAccessToken
                          ? "Leave blank to preserve saved key"
                          : "Optional bearer / X-Api-Key secret"
                      }
                    />
                  </div>
                </>
              ) : null}
            </div>

            {/* Auto-Absent Alert Toggle & Clickable Variable Template Box */}
            <div className="space-y-3 rounded-xl border border-border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-foreground">
                  <input
                    type="checkbox"
                    name="autoAbsentEnabled"
                    checked={autoAbsentEnabled}
                    onChange={(e) => setAutoAbsentEnabled(e.target.checked)}
                    className="h-4 w-4 accent-primary"
                  />
                  Auto-Send Absent Alerts
                </label>
                <span className="text-[11px] text-muted-foreground">
                  Triggered automatically when attendance is saved
                </span>
              </div>

              <div className="space-y-2">
                <Label htmlFor="cfg-absentTpl" className="text-xs">
                  Absent Message Template
                </Label>
                <Textarea
                  ref={templateRef}
                  id="cfg-absentTpl"
                  name="absentTemplate"
                  rows={3}
                  value={absentTemplate}
                  onChange={(e) => setAbsentTemplate(e.target.value)}
                  placeholder={DEFAULT_QR_ABSENT_TEMPLATE}
                  required
                />
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-muted-foreground mr-1">
                    Insert variable:
                  </span>
                  {ABSENT_TEMPLATE_PLACEHOLDERS.map((token) => (
                    <button
                      key={token}
                      type="button"
                      onClick={() => insertTemplateToken(token)}
                      className="rounded-md border border-border bg-secondary/60 px-2 py-0.5 font-mono text-[11px] text-foreground hover:border-primary hover:bg-primary/10 transition-colors cursor-pointer"
                    >
                      {token}
                    </button>
                  ))}
                </div>
                <div className="rounded-lg border border-border bg-secondary/30 p-2.5 text-xs">
                  <span className="font-semibold text-muted-foreground">
                    Live Preview:{" "}
                  </span>
                  <span className="text-foreground">{templatePreview}</span>
                </div>
              </div>
            </div>

            <div className="space-y-3 rounded-xl border border-border bg-secondary/30 p-4 text-xs">
              <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-foreground">
                <input
                  type="checkbox"
                  name="autoSendEnabled"
                  defaultChecked={config.autoSendEnabled}
                  className="h-4 w-4 accent-primary"
                />
                Master Automation: Enable automated WhatsApp notifications from
                this campus
              </label>

              <div className="grid gap-2 pt-2 sm:grid-cols-2 border-t border-border">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    name="autoOnChallan"
                    defaultChecked={config.autoOnChallan}
                    className="h-3.5 w-3.5 accent-primary"
                  />
                  Auto-send on Fee Challan Issue
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    name="autoOnReceipt"
                    defaultChecked={config.autoOnReceipt}
                    className="h-3.5 w-3.5 accent-primary"
                  />
                  Auto-send Fee Payment Receipt
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    name="autoOnExamPublish"
                    defaultChecked={config.autoOnExamPublish}
                    className="h-3.5 w-3.5 accent-primary"
                  />
                  Auto-send Exam Result Published
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    name="autoOnBirthday"
                    defaultChecked={config.autoOnBirthday}
                    className="h-3.5 w-3.5 accent-primary"
                  />
                  Auto-send Daily Birthday Wishes
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span className="flex items-center gap-1">
                <KeyRound className="h-3.5 w-3.5" />
                API keys &amp; access tokens are encrypted with AES-256-GCM.
              </span>
              <Button type="submit" disabled={savePending}>
                <CheckCircle2 className="h-4 w-4" />
                {savePending ? "Saving..." : "Save WhatsApp Settings"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Send Test Message Box (works for Cloud API, Custom Gateway, or QR Gateway) */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Send className="h-4 w-4 text-primary" />
            Test School WhatsApp
          </CardTitle>
          <CardDescription className="text-xs">
            Verify live delivery from{" "}
            <span className="font-mono font-semibold text-foreground">
              {connectedPhone ||
                config.whatsappPhoneNumber ||
                schoolPhone ||
                "Campus Sender"}
            </span>
            .
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            ref={testFormRef}
            onSubmit={handleTestSubmit}
            className="space-y-3"
          >
            <SchoolActionFeedback state={testState} />

            <div className="space-y-1.5">
              <Label htmlFor="test-wa-phone">Test Mobile Number</Label>
              <Input
                id="test-wa-phone"
                name="recipientPhone"
                defaultValue={schoolPhone ?? ""}
                placeholder="0300-1234567"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="test-wa-msg">Sample Message (Optional)</Label>
              <Input
                id="test-wa-msg"
                name="message"
                placeholder="Test automated parent WhatsApp alert"
              />
            </div>

            <Button
              type="submit"
              size="sm"
              variant="outline"
              disabled={testPending}
              className="w-full"
            >
              <Send className="h-3.5 w-3.5" />
              {testPending ? "Sending Test..." : "Send Test WhatsApp"}
            </Button>
          </form>

          {config.lastTestStatus ? (
            <div className="rounded-lg border border-border bg-secondary/40 p-3 text-xs space-y-1">
              <p className="font-semibold">
                Last Test Status:{" "}
                <span className="uppercase">{config.lastTestStatus}</span>
              </p>
              {config.verifiedAt ? (
                <p className="text-muted-foreground">
                  Verified:{" "}
                  {new Date(config.verifiedAt).toLocaleString("en-PK", {
                    dateStyle: "short",
                    timeStyle: "short",
                  })}
                </p>
              ) : null}
              {config.lastTestError ? (
                <p className="text-destructive">{config.lastTestError}</p>
              ) : null}
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
