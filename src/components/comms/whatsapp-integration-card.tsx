"use client";

import { useState } from "react";
import { CheckCircle2, KeyRound, MessageSquareCode, Send, Zap } from "lucide-react";
import { SchoolActionFeedback } from "@/components/school-admin/action-feedback";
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
import {
  saveWhatsAppIntegrationAction,
  sendTestWhatsAppMessageAction,
  type CommsActionState,
} from "@/lib/comms/actions";
import { WHATSAPP_PROVIDER_MODE_LABELS } from "@/lib/comms/schemas";
import { usePreservedAction } from "@/lib/use-preserved-action";
import type {
  TenantWhatsAppSafeView,
  WhatsAppProviderMode,
} from "@/types/database";

const INITIAL_STATE: CommsActionState = {};

export function WhatsAppIntegrationCard({
  slug,
  schoolPhone,
  config,
}: {
  slug: string;
  schoolPhone: string | null;
  config: TenantWhatsAppSafeView;
}) {
  const [mode, setMode] = useState<WhatsAppProviderMode>(config.providerMode);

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

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <MessageSquareCode className="h-4 w-4 text-primary" />
                School WhatsApp Number &amp; Full Automation Setup
              </CardTitle>
              <CardDescription className="text-xs">
                Messages dispatch automatically from this campus&apos;s connected
                WhatsApp sender whenever staff record attendance, fee challans,
                receipts, or exam results.
              </CardDescription>
            </div>
            <Badge variant={config.autoSendEnabled ? "success" : "warning"}>
              <Zap className="mr-1 h-3 w-3" />
              {config.autoSendEnabled ? "Auto-Send ON" : "Auto-Send Paused"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <form
            ref={saveFormRef}
            onSubmit={handleSaveSubmit}
            className="space-y-5"
          >
            <SchoolActionFeedback state={saveState} />

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="cfg-waNumber">School WhatsApp Number</Label>
                <Input
                  id="cfg-waNumber"
                  name="whatsappPhoneNumber"
                  defaultValue={config.whatsappPhoneNumber ?? schoolPhone ?? ""}
                  placeholder="0300-1234567"
                />
              </div>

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
                  <option value="platform_managed">
                    {WHATSAPP_PROVIDER_MODE_LABELS.platform_managed}
                  </option>
                  <option value="meta_cloud_api">
                    {WHATSAPP_PROVIDER_MODE_LABELS.meta_cloud_api}
                  </option>
                  <option value="custom_gateway">
                    {WHATSAPP_PROVIDER_MODE_LABELS.custom_gateway}
                  </option>
                </Select>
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

            <div className="space-y-3 rounded-xl border border-border bg-secondary/30 p-4 text-xs">
              <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-foreground">
                <input
                  type="checkbox"
                  name="autoSendEnabled"
                  defaultChecked={config.autoSendEnabled}
                  className="h-4 w-4 accent-primary"
                />
                Master Automation: Send WhatsApp messages automatically from school
                number (no manual dispatching)
              </label>

              <div className="grid gap-2 pt-2 sm:grid-cols-2 border-t border-border">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    name="autoOnAbsent"
                    defaultChecked={config.autoOnAbsent}
                    className="h-3.5 w-3.5 accent-primary"
                  />
                  Auto-send on Student Absent
                </label>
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
                Access tokens are encrypted at rest with AES-256-GCM.
              </span>
              <Button type="submit" disabled={savePending}>
                <CheckCircle2 className="h-4 w-4" />
                {savePending ? "Saving..." : "Save WhatsApp Integration"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Send Test Message Box */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Send className="h-4 w-4 text-primary" />
            Test School WhatsApp
          </CardTitle>
          <CardDescription className="text-xs">
            Verify live delivery from{" "}
            <span className="font-mono font-semibold text-foreground">
              {config.whatsappPhoneNumber || schoolPhone || "Campus Sender"}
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

