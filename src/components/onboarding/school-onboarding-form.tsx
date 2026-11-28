"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ExternalLink,
  Globe,
  Loader2,
  Sparkles,
} from "lucide-react";
import { AccentColorPicker } from "@/components/ui/accent-color-picker";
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
import { PAKISTAN_PROVINCES, formatPKR } from "@/lib/pk-format";
import { WhatsAppOnboardingFields } from "@/components/comms/whatsapp-onboarding-fields";
import { WHATSAPP_PROVIDER_MODE_LABELS } from "@/lib/comms/schemas";
import {
  publicOnboardSchoolAction,
  type ActionResultState,
} from "@/lib/super-admin/actions";
import { slugifySchoolName } from "@/lib/super-admin/schemas";
import { usePreservedAction } from "@/lib/use-preserved-action";
import {
  formatTenantDisplayHost,
} from "@/lib/tenant/host";
import type { SubscriptionPlan } from "@/types/database";

const INITIAL_STATE: ActionResultState = {};

interface SlugStatus {
  checking: boolean;
  available?: boolean;
  reason?: string;
}

export function SchoolOnboardingForm({
  plans,
  initialPlanId,
  rootDomain,
  activeHost,
  protocol,
  useSubdomains = false,
  serviceRoleConfigured,
}: {
  plans: SubscriptionPlan[];
  initialPlanId: string;
  rootDomain: string;
  activeHost?: string;
  protocol: "http" | "https";
  useSubdomains?: boolean;
  serviceRoleConfigured: boolean;
}) {
  const [selectedPlanId, setSelectedPlanId] = useState(initialPlanId);
  const [schoolName, setSchoolName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [primaryColor, setPrimaryColor] = useState("#0f766e");
  const [slugStatus, setSlugStatus] = useState<SlugStatus>({ checking: false });

  const { formRef, state, pending, handleSubmit } = usePreservedAction(
    publicOnboardSchoolAction,
    INITIAL_STATE
  );

  const selectedPlan =
    plans.find((p) => p.id === selectedPlanId) ?? plans[1] ?? plans[0];

  useEffect(() => {
    const clean = slug.trim().toLowerCase();
    if (!clean) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSlugStatus({ checking: true });
      try {
        const res = await fetch(
          `/api/onboarding/check-slug?slug=${encodeURIComponent(clean)}`,
          { signal: controller.signal }
        );
        const json = (await res.json()) as {
          available: boolean;
          reason?: string;
        };
        setSlugStatus({
          checking: false,
          available: json.available,
          reason: json.reason,
        });
      } catch {
        setSlugStatus({ checking: false });
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [slug]);

  const effectiveSlugStatus = slug.trim()
    ? slugStatus
    : { checking: false, available: undefined, reason: undefined };

  if (state.success && state.provisioned) {
    const info = state.provisioned;
    return (
      <Card className="mx-auto max-w-2xl border-emerald-300 shadow-md">
        <CardHeader className="space-y-3 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <div className="flex justify-center">
            <Badge variant="success">14-Day Free Trial Active</Badge>
          </div>
          <CardTitle className="text-2xl">{info.schoolName} is Live!</CardTitle>
          <CardDescription>
            Your isolated school workspace and starter Pakistani campus defaults
            have been provisioned.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="rounded-xl border border-border bg-secondary/40 p-4 space-y-2 text-sm">
            <div className="flex flex-wrap justify-between gap-2 border-b border-border pb-2">
              <span className="text-muted-foreground">Campus Portal URL</span>
              <span className="font-mono font-semibold text-primary">
                {formatTenantDisplayHost({
                  slug: info.slug,
                  activeHost,
                  configuredRootDomain: rootDomain,
                  useSubdomains,
                })}
              </span>
            </div>
            <div className="flex flex-wrap justify-between gap-2 border-b border-border pb-2">
              <span className="text-muted-foreground">Principal Login</span>
              <span className="font-medium">{info.principalEmail}</span>
            </div>
            <div className="flex flex-wrap justify-between gap-2 border-b border-border pb-2">
              <span className="text-muted-foreground">Selected Plan</span>
              <span className="font-medium">{info.planName}</span>
            </div>
            <div className="flex flex-wrap justify-between gap-2 border-b border-border pb-2">
              <span className="text-muted-foreground">Trial Ends</span>
              <span className="font-medium">
                {new Date(info.trialEndsAt).toLocaleDateString("en-PK", {
                  dateStyle: "medium",
                })}
              </span>
            </div>
            <div className="flex flex-wrap justify-between gap-2 pt-1">
              <span className="text-muted-foreground">Automated WhatsApp</span>
              <span className="font-medium text-emerald-700">
                {info.whatsappPhoneNumber} •{" "}
                {WHATSAPP_PROVIDER_MODE_LABELS[info.whatsappProviderMode]} (
                {info.whatsappAutoSend ? "Auto-Send ON" : "Manual Queue"})
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-border p-4 text-xs text-muted-foreground space-y-1">
            <p className="font-semibold text-foreground">
              Pre-configured Starter Defaults
            </p>
            <p>
              Academic Year 2026–2027 • Classes Playgroup through Class 10 • Fee Heads
              (Monthly Tuition, Admission, Annual, Exam) • Standard BISE Grading Scale •
              SMS &amp; WhatsApp Alert Templates
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            <Button asChild size="lg" className="flex-1">
              <a href={info.loginUrl}>
                Open Campus Login Portal
                <ExternalLink className="h-4 w-4" />
              </a>
            </Button>
            <Button asChild variant="outline" size="lg">
              <Link href="/">Back to Home</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
      <div className="lg:col-span-8">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                <Building2 className="h-5 w-5" />
              </div>
              <div>
                <CardTitle className="text-xl">
                  Launch Your School Portal
                </CardTitle>
                <CardDescription>
                  14-day free trial with instant subdomain provisioning and zero setup
                  fee.
                </CardDescription>
              </div>
            </div>
          </CardHeader>

          <CardContent>
            {!serviceRoleConfigured ? (
              <Alert variant="warning" className="mb-5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <p className="text-xs">
                  Add <code>SUPABASE_SERVICE_ROLE_KEY</code> in <code>.env.local</code>{" "}
                  to activate live school onboarding.
                </p>
              </Alert>
            ) : null}

            <form ref={formRef} onSubmit={handleSubmit} className="space-y-6">
              <input type="hidden" name="planId" value={selectedPlanId} />

              {state.error ? (
                <Alert variant="destructive">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <div className="space-y-1 text-xs">
                    <p className="text-sm font-medium">{state.error}</p>
                    {state.fieldErrors
                      ? Object.entries(state.fieldErrors).map(([k, msgs]) =>
                          msgs?.[0] ? (
                            <p key={k}>
                              <span className="font-mono">{k}:</span> {msgs[0]}
                            </p>
                          ) : null
                        )
                      : null}
                  </div>
                </Alert>
              ) : null}

              {/* Step A: Plan Picker */}
              <div className="space-y-2.5">
                <Label>1. Choose Monthly Subscription Plan (PKR)</Label>
                <div className="grid gap-3 sm:grid-cols-3">
                  {plans.map((plan) => {
                    const active = plan.id === selectedPlanId;
                    return (
                      <button
                        key={plan.id}
                        type="button"
                        onClick={() => setSelectedPlanId(plan.id)}
                        className={`rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                          active
                            ? "border-primary bg-accent/50 ring-1 ring-primary"
                            : "border-border bg-card hover:bg-secondary/50"
                        }`}
                      >
                        <p className="text-sm font-semibold">{plan.name}</p>
                        <p className="mt-1 text-lg font-bold tabular-nums">
                          {formatPKR(plan.monthly_price_pkr)}
                          <span className="text-xs font-normal text-muted-foreground">
                            /mo
                          </span>
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Up to {plan.max_students} students
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step B: School Details */}
              <div className="space-y-4 border-t border-border pt-5">
                <p className="text-sm font-semibold">
                  2. Campus Profile &amp; Subdomain
                </p>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="ob-schoolName">School Name</Label>
                    <Input
                      id="ob-schoolName"
                      name="schoolName"
                      value={schoolName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSchoolName(val);
                        if (!slugEdited) setSlug(slugifySchoolName(val));
                      }}
                      placeholder="Quaid-e-Azam Model High School"
                      required
                    />
                  </div>

                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="ob-slug">School Portal Slug</Label>
                    <div className="flex items-center gap-2">
                      {!useSubdomains ? (
                        <span className="text-xs font-mono text-muted-foreground shrink-0">
                          /tenant/
                        </span>
                      ) : null}
                      <div className="relative flex-1">
                        <Globe className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                        <Input
                          id="ob-slug"
                          name="slug"
                          value={slug}
                          onChange={(e) => {
                            setSlugEdited(true);
                            setSlug(e.target.value.toLowerCase());
                          }}
                          placeholder="quaid-model-lahore"
                          className="pl-9 font-mono"
                          required
                        />
                      </div>
                      {useSubdomains ? (
                        <span className="text-xs text-muted-foreground shrink-0">
                          .{rootDomain}
                        </span>
                      ) : null}
                    </div>
                    {effectiveSlugStatus.checking ? (
                      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        Checking availability...
                      </p>
                    ) : effectiveSlugStatus.available === true ? (
                      <p className="text-xs text-emerald-700 font-medium">
                        Available: {protocol}://
                        {formatTenantDisplayHost({
                          slug,
                          activeHost,
                          configuredRootDomain: rootDomain,
                          useSubdomains,
                        })}
                      </p>
                    ) : effectiveSlugStatus.available === false ? (
                      <p className="text-xs text-destructive">
                        {effectiveSlugStatus.reason}
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="ob-city">City</Label>
                    <Input
                      id="ob-city"
                      name="city"
                      defaultValue="Lahore"
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="ob-province">Province / Region</Label>
                    <Select
                      id="ob-province"
                      name="province"
                      defaultValue="Punjab"
                    >
                      {PAKISTAN_PROVINCES.map((prov) => (
                        <option key={prov} value={prov}>
                          {prov}
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="ob-schoolPhone">School Phone</Label>
                    <Input
                      id="ob-schoolPhone"
                      name="schoolPhone"
                      placeholder="0300-1234567"
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="ob-schoolEmail">School Contact Email</Label>
                    <Input
                      id="ob-schoolEmail"
                      name="schoolEmail"
                      type="email"
                      placeholder="admin@school.edu.pk"
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label>Campus Shifts</Label>
                    <div className="flex items-center gap-4 pt-2 text-sm">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          name="shiftsEnabled"
                          value="morning"
                          defaultChecked
                          className="h-4 w-4 accent-primary"
                        />
                        Morning Shift
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          name="shiftsEnabled"
                          value="evening"
                          className="h-4 w-4 accent-primary"
                        />
                        Evening Shift
                      </label>
                    </div>
                  </div>

                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="ob-color">Portal Accent Color</Label>
                    <AccentColorPicker
                      id="ob-color"
                      name="primaryColor"
                      value={primaryColor}
                      onChange={setPrimaryColor}
                      showPreviewPill
                    />
                  </div>
                </div>
              </div>

              {/* Step C: Principal Account */}
              <div className="space-y-4 border-t border-border pt-5">
                <p className="text-sm font-semibold">
                  3. Principal / Campus Admin Login
                </p>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="ob-principalName">Principal Full Name</Label>
                    <Input
                      id="ob-principalName"
                      name="principalName"
                      placeholder="Mrs. Ayesha Siddiqui"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ob-principalPhone">Principal Mobile</Label>
                    <Input
                      id="ob-principalPhone"
                      name="principalPhone"
                      placeholder="0321-1234567"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ob-principalEmail">Login Email</Label>
                    <Input
                      id="ob-principalEmail"
                      name="principalEmail"
                      type="email"
                      placeholder="principal@school.edu.pk"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ob-principalPassword">Password</Label>
                    <Input
                      id="ob-principalPassword"
                      name="principalPassword"
                      type="password"
                      minLength={8}
                      placeholder="At least 8 characters"
                      required
                    />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="ob-principalCnic">
                      Principal CNIC (Optional)
                    </Label>
                    <Input
                      id="ob-principalCnic"
                      name="principalCnic"
                      placeholder="35202-1234567-1"
                    />
                  </div>
                </div>
              </div>

              {/* Step D: Automated WhatsApp Connection */}
              <div className="border-t border-border pt-5">
                <WhatsAppOnboardingFields idPrefix="ob" />
              </div>

              <Button
                type="submit"
                size="lg"
                disabled={pending || effectiveSlugStatus.available === false}
                className="w-full"
              >
                {pending ? "Provisioning Campus..." : "Create School & Start 14-Day Trial"}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Live Preview Sidebar */}
      <div className="space-y-4 lg:col-span-4 lg:sticky lg:top-8">
        <Card className="overflow-hidden">
          <div className="h-2 w-full" style={{ backgroundColor: primaryColor }} />
          <CardHeader>
            <Badge variant="outline" className="w-fit font-mono text-xs">
              {formatTenantDisplayHost({
                slug: slug || "campus-slug",
                activeHost,
                configuredRootDomain: rootDomain,
                useSubdomains,
              })}
            </Badge>
            <CardTitle className="pt-2 text-lg">
              {schoolName || "Your School Campus"}
            </CardTitle>
            <CardDescription>
              Dedicated multi-tenant subdomain with strict PostgreSQL RLS
              isolation.
            </CardDescription>
          </CardHeader>
          {selectedPlan ? (
            <CardContent className="space-y-3 border-t border-border pt-4 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-semibold flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-primary" />
                  {selectedPlan.name}
                </span>
                <Badge variant="success">14d Free Trial</Badge>
              </div>
              <p className="text-2xl font-bold tabular-nums">
                {formatPKR(selectedPlan.monthly_price_pkr)}
                <span className="text-xs font-normal text-muted-foreground">
                  {" "}
                  / month after trial
                </span>
              </p>
              <ul className="space-y-1 text-xs text-muted-foreground">
                <li>• Up to {selectedPlan.max_students} active students</li>
                <li>
                  • {selectedPlan.monthly_sms_quota.toLocaleString("en-PK")}{" "}
                  Branded SMS / mo
                </li>
                <li>
                  • {selectedPlan.monthly_whatsapp_quota.toLocaleString("en-PK")}{" "}
                  WhatsApp alerts / mo
                </li>
                <li>
                  •{" "}
                  {selectedPlan.features?.jazzcash_easypaisa
                    ? "JazzCash & EasyPaisa Merchant APIs"
                    : "Counter Cash POS & Barcoded Challans"}
                </li>
              </ul>
            </CardContent>
          ) : null}
        </Card>
      </div>
    </div>
  );
}
