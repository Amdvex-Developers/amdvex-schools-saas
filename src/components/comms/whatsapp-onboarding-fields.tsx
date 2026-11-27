"use client";

import { useState } from "react";
import { MessageSquareCode } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { WhatsAppProviderMode } from "@/types/database";

export function WhatsAppOnboardingFields({
  idPrefix,
  schoolPhoneHint,
}: {
  idPrefix: string;
  schoolPhoneHint?: string;
}) {
  const [mode, setMode] = useState<WhatsAppProviderMode>("platform_managed");

  return (
    <div className="space-y-4 rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/20">
      <div className="flex items-start gap-2.5">
        <MessageSquareCode className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
        <div className="space-y-0.5">
          <p className="text-sm font-semibold text-foreground">
            Automated School WhatsApp Integration
          </p>
          <p className="text-xs text-muted-foreground">
            Connect the school&apos;s official WhatsApp number so absent notices,
            monthly fee challans, receipts, and exam results go out automatically
            to parents without manual sending.
          </p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-waNumber`}>
            School WhatsApp Sender Number
          </Label>
          <Input
            id={`${idPrefix}-waNumber`}
            name="whatsappPhoneNumber"
            placeholder={schoolPhoneHint || "0300-1234567 (defaults to school phone)"}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-waMode`}>WhatsApp Connection Mode</Label>
          <Select
            id={`${idPrefix}-waMode`}
            name="whatsappProviderMode"
            value={mode}
            onChange={(e) => setMode(e.target.value as WhatsAppProviderMode)}
          >
            <option value="platform_managed">
              Instant Auto-Setup (Connect API Anytime Later)
            </option>
            <option value="meta_cloud_api">
              School&apos;s Official Meta WhatsApp Cloud API
            </option>
            <option value="custom_gateway">
              School&apos;s WhatsApp Web / Bridge Webhook URL
            </option>
          </Select>
        </div>

        {mode === "meta_cloud_api" ? (
          <>
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-waPhoneId`}>
                Meta Phone Number ID
              </Label>
              <Input
                id={`${idPrefix}-waPhoneId`}
                name="whatsappMetaPhoneNumberId"
                placeholder="e.g. 549201928374651"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-waWabaId`}>
                Meta WABA ID (Optional)
              </Label>
              <Input
                id={`${idPrefix}-waWabaId`}
                name="whatsappMetaWabaId"
                placeholder="e.g. 382910475612093"
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor={`${idPrefix}-waToken`}>
                Meta Permanent Access Token
              </Label>
              <Input
                id={`${idPrefix}-waToken`}
                name="whatsappAccessToken"
                type="password"
                placeholder="EAAG..."
                required
              />
            </div>
          </>
        ) : null}

        {mode === "custom_gateway" ? (
          <>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor={`${idPrefix}-waGatewayUrl`}>
                WhatsApp Bridge / Webhook Endpoint URL
              </Label>
              <Input
                id={`${idPrefix}-waGatewayUrl`}
                name="whatsappCustomGatewayUrl"
                type="url"
                placeholder="https://your-whatsapp-bridge.example.com/send"
                required
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor={`${idPrefix}-waBridgeToken`}>
                Bridge API Key / Bearer Token (Optional)
              </Label>
              <Input
                id={`${idPrefix}-waBridgeToken`}
                name="whatsappAccessToken"
                type="password"
                placeholder="Encrypted at rest"
              />
            </div>
          </>
        ) : null}
      </div>

      <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
        <input
          type="checkbox"
          name="whatsappAutoSend"
          defaultChecked
          className="h-4 w-4 accent-primary"
        />
        Enable 100% Automated Parent Alerts (auto-send on absent, challan
        generation, fee payment, exam publish &amp; birthdays)
      </label>
    </div>
  );
}

