"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  Send,
  ShieldCheck,
} from "lucide-react";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import {
  submitBrokerLeadAction,
  type BrokerActionState,
} from "@/lib/brokers/actions";
import type { BrokerPortalData } from "@/lib/brokers/queries";
import { usePreservedAction } from "@/lib/use-preserved-action";
import type { BrokerLead, BrokerReferredSchoolStatus } from "@/types/database";

const INITIAL_STATE: BrokerActionState = {};

function renderLeadBadge(status: BrokerLead["status"]) {
  switch (status) {
    case "registered":
      return <Badge variant="success">Registered</Badge>;
    case "rejected":
      return <Badge variant="destructive">Rejected</Badge>;
    case "pending_review":
    default:
      return <Badge variant="warning">Pending Review</Badge>;
  }
}

function renderTenantBadge(status: BrokerReferredSchoolStatus["status"]) {
  switch (status) {
    case "active":
      return <Badge variant="success">Active</Badge>;
    case "trial":
      return <Badge variant="secondary">Trial</Badge>;
    case "past_due":
      return <Badge variant="warning">Past Due</Badge>;
    case "suspended":
    case "cancelled":
      return <Badge variant="destructive">{status}</Badge>;
  }
}

export function BrokerPortal({
  data,
  isSuperAdminPreview,
}: {
  data: BrokerPortalData;
  isSuperAdminPreview: boolean;
}) {
  const router = useRouter();
  const [copiedCode, setCopiedCode] = useState(false);

  const { formRef, state, pending, handleSubmit } = usePreservedAction(
    submitBrokerLeadAction,
    INITIAL_STATE
  );

  useEffect(() => {
    if (state.success) {
      formRef.current?.reset();
    }
  }, [state.success, formRef]);

  function handleCopyCode(code: string) {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(code).catch(() => undefined);
    }
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  }

  const broker = data.broker;

  return (
    <div className="space-y-6">
      {isSuperAdminPreview ? (
        <Card className="border-primary/25 bg-primary/[0.03]">
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <Eye className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <div className="space-y-0.5">
                <p className="text-sm font-medium text-foreground">
                  Super Admin Broker Inspection Mode
                </p>
                <p className="text-xs text-muted-foreground">
                  Viewing the locked-down read/insert Broker Portal. Lead
                  submission is disabled while inspecting as Super Admin.
                </p>
              </div>
            </div>
            {data.allBrokersForPreview.length > 0 ? (
              <Select
                aria-label="Select broker to inspect"
                value={broker?.id ?? ""}
                onChange={(e) => {
                  const id = e.target.value;
                  router.push(id ? `/broker?brokerId=${id}` : "/broker");
                }}
                className="sm:w-72"
              >
                {data.allBrokersForPreview.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.full_name} ({item.referral_code})
                  </option>
                ))}
              </Select>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {!broker ? (
        <Card>
          <CardHeader>
            <CardTitle>No Partner Broker Profile Selected</CardTitle>
            <CardDescription>
              Create a Partner Broker account in Super Admin &rarr; Brokers
              &amp; Leads to inspect their portal view here.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <>
          <Card>
            <CardContent className="flex flex-col gap-5 p-6 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-heading text-xl font-bold text-foreground">
                    {broker.full_name}
                  </h2>
                  <Badge
                    variant={
                      broker.status === "active" ? "success" : "destructive"
                    }
                  >
                    {broker.status === "active" ? "Active Partner" : "Suspended"}
                  </Badge>
                </div>
                <p className="text-sm text-muted-foreground">
                  {broker.city} ·{" "}
                  <span className="font-mono">{broker.phone}</span> ·{" "}
                  <span className="font-mono">{broker.email}</span>
                </p>
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                  Read-only partner profile managed by Platform Super Admin.
                  Commission rate:{" "}
                  <span className="font-mono font-semibold text-foreground tabular-nums">
                    {broker.commission_percent}%
                  </span>
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 px-4 py-3 sm:justify-end">
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                    Assigned Referral Code
                  </p>
                  <p className="font-mono text-lg font-bold tracking-wide text-foreground">
                    {broker.referral_code}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleCopyCode(broker.referral_code)}
                >
                  {copiedCode ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-primary" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy
                    </>
                  )}
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card id="request-onboarding">
            <CardHeader>
              <CardTitle>Request School Onboarding</CardTitle>
              <CardDescription>
                Submit a qualified school lead directly to Platform Super Admin.
                Once submitted, requests are locked and reviewed internally.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                ref={formRef}
                onSubmit={handleSubmit}
                className="space-y-4"
              >
                {state.error ? (
                  <Alert variant="destructive">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <div className="space-y-1 text-xs">
                      <p className="text-sm font-medium">{state.error}</p>
                      {state.fieldErrors
                        ? Object.entries(state.fieldErrors).map(
                          ([field, msgs]) =>
                            msgs?.[0] ? (
                              <p key={field}>
                                <span className="font-mono">{field}:</span>{" "}
                                {msgs[0]}
                              </p>
                            ) : null
                        )
                        : null}
                    </div>
                  </Alert>
                ) : null}

                {state.success && state.message ? (
                  <Alert variant="info">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <p className="text-sm">{state.message}</p>
                  </Alert>
                ) : null}

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="space-y-1.5 sm:col-span-2 lg:col-span-2">
                    <Label htmlFor="bl-schoolName">School Name</Label>
                    <Input
                      id="bl-schoolName"
                      name="schoolName"
                      placeholder="e.g., Horizon Grammar High School"
                      disabled={isSuperAdminPreview || broker.status !== "active"}
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="bl-city">City</Label>
                    <Input
                      id="bl-city"
                      name="city"
                      placeholder="e.g., Lahore"
                      disabled={isSuperAdminPreview || broker.status !== "active"}
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="bl-principalName">Principal Name</Label>
                    <Input
                      id="bl-principalName"
                      name="principalName"
                      placeholder="Full name"
                      disabled={isSuperAdminPreview || broker.status !== "active"}
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="bl-principalPhone">Principal Phone</Label>
                    <Input
                      id="bl-principalPhone"
                      name="principalPhone"
                      placeholder="0300-1234567"
                      className="font-mono"
                      disabled={isSuperAdminPreview || broker.status !== "active"}
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="bl-approxStudents">
                      Approx. Students (Optional)
                    </Label>
                    <Input
                      id="bl-approxStudents"
                      name="approxStudents"
                      type="number"
                      min={1}
                      max={50000}
                      placeholder="e.g., 450"
                      className="font-mono tabular-nums"
                      disabled={isSuperAdminPreview || broker.status !== "active"}
                    />
                  </div>

                  <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
                    <Label htmlFor="bl-notes">Notes for Super Admin (Optional)</Label>
                    <Textarea
                      id="bl-notes"
                      name="notes"
                      rows={2}
                      placeholder="Preferred monthly plan, branch count, or onboarding timeline..."
                      disabled={isSuperAdminPreview || broker.status !== "active"}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end">
                  <Button
                    type="submit"
                    disabled={
                      pending || isSuperAdminPreview || broker.status !== "active"
                    }
                  >
                    <Send className="h-4 w-4" />
                    {pending
                      ? "Submitting Request..."
                      : "Submit Onboarding Request"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Submitted Onboarding Requests (Read-Only)</CardTitle>
              <CardDescription>
                Status of school onboarding leads you submitted to Super Admin.
                Submitted records cannot be modified or deleted.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="rounded-lg border border-border bg-card overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>School &amp; City</TableHead>
                      <TableHead>Principal</TableHead>
                      <TableHead>Est. Students</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Submitted</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.leads.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={5}
                          className="py-8 text-center text-sm text-muted-foreground"
                        >
                          No school onboarding requests submitted yet.
                        </TableCell>
                      </TableRow>
                    ) : (
                      data.leads.map((lead) => (
                        <TableRow key={lead.id}>
                          <TableCell>
                            <div className="space-y-0.5">
                              <p className="font-medium text-foreground">
                                {lead.school_name}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {lead.city}
                              </p>
                              {lead.rejection_reason ? (
                                <p className="text-xs text-destructive">
                                  Note: {lead.rejection_reason}
                                </p>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="space-y-0.5">
                              <p className="text-sm">{lead.principal_name}</p>
                              <p className="font-mono text-xs text-muted-foreground">
                                {lead.principal_phone}
                              </p>
                            </div>
                          </TableCell>
                          <TableCell className="font-mono text-xs tabular-nums">
                            {lead.approx_students ?? "—"}
                          </TableCell>
                          <TableCell>{renderLeadBadge(lead.status)}</TableCell>
                          <TableCell className="text-right font-mono text-xs text-muted-foreground tabular-nums">
                            {new Date(lead.created_at).toLocaleDateString("en-PK")}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-primary" />
                Registered Schools Attributed to Your Code (Read-Only)
              </CardTitle>
              <CardDescription>
                Non-sensitive summary status of schools provisioned under{" "}
                <code className="font-mono font-semibold text-foreground">
                  {broker.referral_code}
                </code>
                . Campus operational portals remain private to school staff and
                Super Admin.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="rounded-lg border border-border bg-card overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>School Name</TableHead>
                      <TableHead>City</TableHead>
                      <TableHead>Plan</TableHead>
                      <TableHead>Code Used</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Registered</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.referredSchools.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={6}
                          className="py-8 text-center text-sm text-muted-foreground"
                        >
                          No registered schools linked to your referral code yet.
                        </TableCell>
                      </TableRow>
                    ) : (
                      data.referredSchools.map((school) => (
                        <TableRow key={school.id}>
                          <TableCell className="font-medium text-foreground">
                            {school.school_name}
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground">
                            {school.city}
                          </TableCell>
                          <TableCell className="text-sm">
                            {school.plan_name}
                          </TableCell>
                          <TableCell>
                            <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                              {school.referral_code_used ?? broker.referral_code}
                            </code>
                          </TableCell>
                          <TableCell>
                            {renderTenantBadge(school.status)}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs text-muted-foreground tabular-nums">
                            {new Date(school.created_at).toLocaleDateString(
                              "en-PK"
                            )}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

