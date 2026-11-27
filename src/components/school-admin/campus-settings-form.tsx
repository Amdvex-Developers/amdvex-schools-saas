"use client";

import { useEffect, useRef, useState } from "react";
import { TenantLink } from "@/components/tenant/tenant-link";
import { Building2, ImagePlus, MessageSquareCode, Palette, Save } from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import {
  formatPKR,
  PAKISTAN_PROVINCES,
  SHIFT_LABELS,
} from "@/lib/pk-format";
import {
  type SchoolActionState,
  updateCampusProfileAction,
} from "@/lib/school-admin/actions";
import { usePreservedAction } from "@/lib/use-preserved-action";
import type { SubscriptionPlan, Tenant } from "@/types/database";

const INITIAL_STATE: SchoolActionState = {};

export function CampusSettingsForm({
  tenant,
  plan,
  r2Configured,
  rootDomain,
}: {
  tenant: Tenant;
  plan: SubscriptionPlan | null;
  r2Configured: boolean;
  rootDomain: string;
}) {
  const boundAction = updateCampusProfileAction.bind(null, tenant.slug);
  const { formRef, state, pending, handleSubmit } = usePreservedAction(
    boundAction,
    INITIAL_STATE
  );
  const [prevUpdatedAt, setPrevUpdatedAt] = useState(tenant.updated_at);
  const [primaryColor, setPrimaryColor] = useState(tenant.primary_color);
  const [logoUrl, setLogoUrl] = useState(tenant.logo_url ?? "");
  const [logoPreviewFailed, setLogoPreviewFailed] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (tenant.updated_at !== prevUpdatedAt) {
    setPrevUpdatedAt(tenant.updated_at);
    setPrimaryColor(tenant.primary_color);
    setLogoUrl(tenant.logo_url ?? "");
    setLogoPreviewFailed(false);
  }

  useEffect(() => {
    if (state.success && fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }, [state.success]);

  const canRenderLogoPreview =
    /^https?:\/\/[^\s]+$/i.test(logoUrl.trim()) && !logoPreviewFailed;

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Building2 className="h-5 w-5 text-primary" />
            Campus Identity, Contact & Shifts
          </CardTitle>
          <CardDescription>
            Appears on barcoded fee challans, QR verification certificates,
            result cards, and the Parent Portal.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form ref={formRef} onSubmit={handleSubmit} className="space-y-5">
            <SchoolActionFeedback state={state} />

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="name">School Name</Label>
                <Input
                  id="name"
                  name="name"
                  defaultValue={tenant.name}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="shortName">Short Name / Abbreviation</Label>
                <Input
                  id="shortName"
                  name="shortName"
                  defaultValue={tenant.short_name ?? ""}
                  placeholder="e.g. DSS"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="primaryColor">Brand Accent Color</Label>
                <div className="flex items-center gap-2">
                  <input
                    id="primaryColor"
                    name="primaryColor"
                    type="color"
                    value={primaryColor}
                    onChange={(e) => setPrimaryColor(e.target.value)}
                    className="h-10 w-14 cursor-pointer rounded-lg border border-input bg-card p-1"
                  />
                  <div className="flex items-center gap-1.5 rounded-lg border border-border bg-secondary/40 px-3 py-2 font-mono text-xs">
                    <Palette className="h-3.5 w-3.5 text-muted-foreground" />
                    {primaryColor}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="registrationNo">BISE / Registration No.</Label>
                <Input
                  id="registrationNo"
                  name="registrationNo"
                  defaultValue={tenant.registration_no ?? ""}
                  placeholder="Optional registration code"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="emisCode">EMIS Code</Label>
                <Input
                  id="emisCode"
                  name="emisCode"
                  defaultValue={tenant.emis_code ?? ""}
                  placeholder="e.g. 35220145"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="phone">Campus Contact Mobile / PTCL</Label>
                <Input
                  id="phone"
                  name="phone"
                  defaultValue={tenant.phone ?? ""}
                  placeholder="0300-1234567"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="email">Official Campus Email</Label>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  defaultValue={tenant.email ?? ""}
                  placeholder="info@school.edu.pk"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="city">City</Label>
                <Input
                  id="city"
                  name="city"
                  defaultValue={tenant.city}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="province">Province / Region</Label>
                <Select
                  id="province"
                  name="province"
                  defaultValue={tenant.province}
                >
                  {PAKISTAN_PROVINCES.map((prov) => (
                    <option key={prov} value={prov}>
                      {prov}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="address">Campus Street Address</Label>
                <Textarea
                  id="address"
                  name="address"
                  defaultValue={tenant.address ?? ""}
                  placeholder="e.g. Plot 14-B, Main Boulevard, Model Town, Lahore"
                  rows={2}
                />
              </div>
            </div>

            <div className="space-y-2 rounded-xl border border-border bg-secondary/30 p-4">
              <Label>Active Campus Shifts</Label>
              <div className="flex flex-wrap gap-4 pt-1">
                {(["morning", "evening"] as const).map((shift) => (
                  <label
                    key={shift}
                    className="flex cursor-pointer items-center gap-2 text-sm"
                  >
                    <input
                      type="checkbox"
                      name="shiftsEnabled"
                      value={shift}
                      defaultChecked={tenant.shifts_enabled.includes(shift)}
                      className="h-4 w-4 rounded border-input accent-primary"
                    />
                    {SHIFT_LABELS[shift]}
                  </label>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                Determines available shift sections in Academic Setup and daily
                attendance sheets.
              </p>
            </div>

            <div className="space-y-3 rounded-xl border border-border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="logoUrl" className="flex items-center gap-2">
                  <ImagePlus className="h-4 w-4 text-primary" />
                  School Crest / Logo
                </Label>
                <Badge variant={r2Configured ? "success" : "secondary"}>
                  {r2Configured ? "Cloudflare R2 Ready" : "URL Mode (R2 Optional)"}
                </Badge>
              </div>

              <div className="flex items-center gap-3">
                {canRenderLogoPreview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={logoUrl.trim()}
                    alt={`${tenant.name} logo preview`}
                    onError={() => setLogoPreviewFailed(true)}
                    className="h-10 w-10 shrink-0 rounded-lg border border-border object-cover bg-card"
                  />
                ) : null}
                <Input
                  id="logoUrl"
                  name="logoUrl"
                  value={logoUrl}
                  onChange={(e) => {
                    setLogoUrl(e.target.value);
                    setLogoPreviewFailed(false);
                  }}
                  placeholder="https://... or R2 object key"
                />
              </div>

              {r2Configured ? (
                <div className="space-y-1">
                  <Label
                    htmlFor="logoFile"
                    className="text-xs text-muted-foreground"
                  >
                    Or upload new logo to Cloudflare R2 (PNG/JPG/WEBP, max 2 MB)
                  </Label>
                  <Input
                    ref={fileInputRef}
                    id="logoFile"
                    name="logoFile"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                  />
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Cloudflare R2 environment keys are not configured yet in{" "}
                  <code>.env.local</code>. You can paste any logo URL above now
                  and enable R2 uploads later.
                </p>
              )}
            </div>

            <Button type="submit" disabled={pending}>
              <Save className="h-4 w-4" />
              {pending ? "Saving Settings..." : "Save Campus Settings"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Subdomain & Plan Summary</CardTitle>
            <CardDescription className="text-xs">
              Managed at platform level by Amdvex Super Admin.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Subdomain</span>
              <code className="rounded bg-secondary px-2 py-0.5 text-xs">
                {tenant.slug}.{rootDomain}
              </code>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Status</span>
              <Badge variant="success" className="capitalize">
                {tenant.status.replace("_", " ")}
              </Badge>
            </div>
            {plan ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Plan</span>
                  <span className="font-medium">{plan.name}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Monthly Fee</span>
                  <span className="font-medium tabular-nums">
                    {formatPKR(plan.monthly_price_pkr)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Student Quota</span>
                  <span className="font-medium tabular-nums">
                    {tenant.max_students_override ?? plan.max_students}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Staff Quota</span>
                  <span className="font-medium tabular-nums">
                    {plan.max_staff}
                  </span>
                </div>
              </>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <MessageSquareCode className="h-4 w-4 text-primary" />
              WhatsApp Automation
            </CardTitle>
            <CardDescription className="text-xs">
              Configure the school&apos;s WhatsApp sender number, Meta Cloud
              API or Bridge webhook, and automated parent alerts.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline" size="sm" className="w-full">
              <TenantLink href="/admin/communications">
                Configure Automated WhatsApp
              </TenantLink>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
