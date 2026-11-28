"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { BrokersAndLeadsTab } from "@/components/super-admin/brokers-leads-tab";
import type { SchoolDialogPrefill } from "@/components/super-admin/school-dialogs";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import type { BrokerLeadJoinedRow } from "@/lib/brokers/queries";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SuperAdminMetricsCards } from "@/components/super-admin/metrics-cards";
import { PlansManager } from "@/components/super-admin/plans-manager";
import { CreateSchoolDialog } from "@/components/super-admin/school-dialogs";
import { SchoolsManagementTable } from "@/components/super-admin/schools-table";
import { formatPKR } from "@/lib/pk-format";
import type { SuperAdminOverviewData } from "@/lib/super-admin/queries";

export function SuperAdminDashboard({
  data,
  rootDomain,
  activeHost,
  protocol,
  useSubdomains = false,
}: {
  data: SuperAdminOverviewData;
  rootDomain: string;
  activeHost?: string;
  protocol: "http" | "https";
  useSubdomains?: boolean;
}) {
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") === "brokers" ? "brokers" : "schools";
  const [activeTab, setActiveTab] = useState(initialTab);
  const [approvePrefill, setApprovePrefill] = useState<
    SchoolDialogPrefill | undefined
  >(undefined);
  const [approveDialogOpen, setApproveDialogOpen] = useState(false);

  const pendingLeadsCount = data.brokersOverview.leads.filter(
    (l) => l.status === "pending_review"
  ).length;

  function handleApproveLead(lead: BrokerLeadJoinedRow) {
    setApprovePrefill({
      schoolName: lead.school_name,
      city: lead.city,
      principalName: lead.principal_name,
      principalPhone: lead.principal_phone,
      referredByBrokerId: lead.broker_id,
      referralCodeUsed: lead.brokerReferralCode,
      sourceLeadId: lead.id,
    });
    setApproveDialogOpen(true);
  }
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Platform Super Admin Control Plane
          </h1>
          <p className="text-sm text-muted-foreground">
            Manage onboarded Pakistani &amp; global campuses, monthly PKR
            subscriptions, and SMS/WhatsApp quotas.
          </p>
        </div>

        {data.serviceRoleConfigured ? (
          <>
            <CreateSchoolDialog
              plans={data.plans}
              rootDomain={rootDomain}
              brokers={data.brokersOverview.brokers}
            />
            <CreateSchoolDialog
              plans={data.plans}
              rootDomain={rootDomain}
              brokers={data.brokersOverview.brokers}
              prefill={approvePrefill}
              controlledOpen={approveDialogOpen}
              onControlledOpenChange={setApproveDialogOpen}
              hideTrigger
            />
          </>
        ) : null}
      </div>

      {!data.serviceRoleConfigured ? (
        <Alert variant="warning">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="space-y-1 text-sm">
            <p className="font-semibold">
              Add SUPABASE_SERVICE_ROLE_KEY to Enable Live Provisioning
            </p>
            <p className="text-xs">
              Paste your project&apos;s Secret / Service Role key from Supabase
              Dashboard → Project Settings → API Keys into{" "}
              <code>.env.local</code>. Then you can create schools, manage plans,
              and allocate credits live.
            </p>
          </div>
        </Alert>
      ) : null}

      <SuperAdminMetricsCards metrics={data.metrics} />

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList>
          <TabsTrigger value="schools">
            Schools ({data.schools.length})
          </TabsTrigger>
          <TabsTrigger value="brokers">
            Brokers &amp; Leads ({data.brokersOverview.brokers.length})
            {pendingLeadsCount > 0 ? (
              <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-800">
                {pendingLeadsCount}
              </span>
            ) : null}
          </TabsTrigger>
          <TabsTrigger value="plans">
            Monthly Plans ({data.plans.length})
          </TabsTrigger>
          <TabsTrigger value="ledger">Billing &amp; Credit Ledger</TabsTrigger>
          <TabsTrigger value="audit">
            Platform Audit ({data.recentAuditLogs.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="schools">
          <SchoolsManagementTable
            schools={data.schools}
            plans={data.plans}
            rootDomain={rootDomain}
            activeHost={activeHost}
            protocol={protocol}
            useSubdomains={useSubdomains}
            referenceNowIso={data.referenceNowIso}
          />
        </TabsContent>

        <TabsContent value="brokers">
          <BrokersAndLeadsTab
            overview={data.brokersOverview}
            serviceRoleConfigured={data.serviceRoleConfigured}
            onApproveLead={handleApproveLead}
          />
        </TabsContent>

        <TabsContent value="plans">
          <PlansManager plans={data.plans} />
        </TabsContent>

        <TabsContent value="ledger">
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Recent Subscription Events
                </CardTitle>
                <CardDescription>
                  Latest trial, activation, renewal, and suspension records.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {data.recentSubscriptions.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No subscription entries recorded yet.
                  </p>
                ) : (
                  data.recentSubscriptions.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex items-start justify-between gap-3 rounded-lg border border-border p-3 text-sm"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <p className="font-medium truncate">
                          {entry.tenant?.name ?? entry.tenant_id}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {entry.plan?.name ?? "Plan"} • {entry.billing_cycle}
                          {entry.payment_reference
                            ? ` • Ref: ${entry.payment_reference}`
                            : ""}
                        </p>
                        {entry.notes ? (
                          <p className="text-xs text-muted-foreground">
                            {entry.notes}
                          </p>
                        ) : null}
                      </div>
                      <div className="text-right shrink-0 space-y-1">
                        <Badge
                          variant={
                            entry.status === "active"
                              ? "success"
                              : entry.status === "trial"
                                ? "warning"
                                : "destructive"
                          }
                        >
                          {entry.status}
                        </Badge>
                        <p className="text-xs font-semibold tabular-nums">
                          {formatPKR(entry.price_pkr)}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  SMS &amp; WhatsApp Credit Ledger
                </CardTitle>
                <CardDescription>
                  Audit trail of credits allocated to school campuses.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {data.recentCredits.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No credit allocations recorded yet.
                  </p>
                ) : (
                  data.recentCredits.map((credit) => (
                    <div
                      key={credit.id}
                      className="flex items-start justify-between gap-3 rounded-lg border border-border p-3 text-sm"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <p className="font-medium truncate">
                          {credit.tenant?.name ?? credit.tenant_id}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {credit.reason}
                        </p>
                      </div>
                      <div className="text-right shrink-0 space-y-1">
                        <Badge variant="outline" className="uppercase">
                          {credit.channel}
                        </Badge>
                        <p className="text-xs font-semibold tabular-nums">
                          {credit.credits_delta > 0
                            ? `+${credit.credits_delta}`
                            : credit.credits_delta}{" "}
                          <span className="text-muted-foreground font-normal">
                            (bal {credit.balance_after})
                          </span>
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="audit">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Cross-Campus Security &amp; Audit Trail
              </CardTitle>
              <CardDescription>
                Latest actions recorded across onboarding, credits, fees, exams,
                and campus communications.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {data.recentAuditLogs.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No audit trail events recorded yet.
                </p>
              ) : (
                data.recentAuditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-col gap-1.5 rounded-lg border border-border p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline" className="uppercase">
                          {log.tenantSlug || log.category}
                        </Badge>
                        <span className="font-mono font-semibold">
                          {log.action}
                        </span>
                        <span className="text-muted-foreground">
                          by {log.actorName}
                        </span>
                      </div>
                      <p className="truncate font-mono text-[11px] text-muted-foreground">
                        {log.tenantName ?? "Platform"} • {log.entity_type}
                        {Object.keys(log.details ?? {}).length > 0
                          ? ` • ${JSON.stringify(log.details)}`
                          : ""}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                      {new Date(log.created_at).toLocaleString("en-PK", {
                        dateStyle: "short",
                        timeStyle: "short",
                      })}
                    </span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

