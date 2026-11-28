"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Search,
  UserCheck,
  XCircle,
} from "lucide-react";
import {
  CreateBrokerDialog,
  EditBrokerDialog,
} from "@/components/super-admin/broker-dialogs";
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
import { Select } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  superAdminRejectBrokerLeadAction,
  type BrokerActionState,
} from "@/lib/brokers/actions";
import type {
  BrokerLeadJoinedRow,
  SuperAdminBrokersOverview,
} from "@/lib/brokers/queries";

function renderLeadStatusBadge(status: BrokerLeadJoinedRow["status"]) {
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

export function BrokersAndLeadsTab({
  overview,
  serviceRoleConfigured,
  onApproveLead,
}: {
  overview: SuperAdminBrokersOverview;
  serviceRoleConfigured: boolean;
  onApproveLead: (lead: BrokerLeadJoinedRow) => void;
}) {
  const [leadFilter, setLeadFilter] = useState<string>("all");
  const [brokerSearch, setBrokerSearch] = useState("");
  const [rejectingLeadId, setRejectingLeadId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [feedback, setFeedback] = useState<BrokerActionState | null>(null);
  const [isPending, startTransition] = useTransition();

  const pendingCount = useMemo(
    () => overview.leads.filter((l) => l.status === "pending_review").length,
    [overview.leads]
  );

  const filteredLeads = useMemo(() => {
    if (leadFilter === "all") return overview.leads;
    return overview.leads.filter((l) => l.status === leadFilter);
  }, [overview.leads, leadFilter]);

  const filteredBrokers = useMemo(() => {
    const q = brokerSearch.trim().toLowerCase();
    if (!q) return overview.brokers;
    return overview.brokers.filter(
      (b) =>
        b.full_name.toLowerCase().includes(q) ||
        b.email.toLowerCase().includes(q) ||
        b.city.toLowerCase().includes(q) ||
        b.referral_code.toLowerCase().includes(q)
    );
  }, [overview.brokers, brokerSearch]);

  function handleConfirmReject(leadId: string) {
    const formData = new FormData();
    formData.set("leadId", leadId);
    if (rejectionReason.trim()) {
      formData.set("rejectionReason", rejectionReason.trim());
    }

    startTransition(async () => {
      const result = await superAdminRejectBrokerLeadAction(formData);
      setFeedback(result);
      if (result.success) {
        setRejectingLeadId(null);
        setRejectionReason("");
      }
    });
  }

  return (
    <div className="space-y-6">
      {feedback?.error ? (
        <Alert variant="destructive">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p className="text-sm">{feedback.error}</p>
        </Alert>
      ) : null}
      {feedback?.success && feedback.message ? (
        <Alert variant="info">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <p className="text-sm">{feedback.message}</p>
        </Alert>
      ) : null}

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>School Onboarding Requests</CardTitle>
            <CardDescription>
              Incoming leads submitted by Partner Brokers awaiting Super Admin
              approval and campus provisioning.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            {pendingCount > 0 ? (
              <Badge variant="warning" className="font-mono tabular-nums">
                {pendingCount} Pending
              </Badge>
            ) : null}
            <Select
              aria-label="Filter onboarding requests by status"
              value={leadFilter}
              onChange={(e) => setLeadFilter(e.target.value)}
              className="w-44"
            >
              <option value="all">All Requests ({overview.leads.length})</option>
              <option value="pending_review">Pending Review ({pendingCount})</option>
              <option value="registered">Registered</option>
              <option value="rejected">Rejected</option>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          <div className="rounded-lg border border-border bg-card overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>School &amp; Notes</TableHead>
                  <TableHead>Referring Broker</TableHead>
                  <TableHead>Principal Contact</TableHead>
                  <TableHead>Est. Students</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Review Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredLeads.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={6}
                      className="py-10 text-center text-sm text-muted-foreground"
                    >
                      No school onboarding requests match the selected filter.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredLeads.map((lead) => (
                    <TableRow key={lead.id}>
                      <TableCell>
                        <div className="space-y-0.5">
                          <p className="font-medium text-foreground">
                            {lead.school_name}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {lead.city} ·{" "}
                            {new Date(lead.created_at).toLocaleDateString("en-PK")}
                          </p>
                          {lead.notes ? (
                            <p className="max-w-xs text-xs text-muted-foreground line-clamp-2">
                              {lead.notes}
                            </p>
                          ) : null}
                          {lead.rejection_reason ? (
                            <p className="text-xs text-destructive">
                              Reason: {lead.rejection_reason}
                            </p>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="space-y-1">
                          <p className="text-sm font-medium">{lead.brokerName}</p>
                          <code className="inline-block rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] font-medium text-foreground">
                            {lead.brokerReferralCode}
                          </code>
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
                      <TableCell>{renderLeadStatusBadge(lead.status)}</TableCell>
                      <TableCell className="text-right">
                        {lead.status === "pending_review" ? (
                          rejectingLeadId === lead.id ? (
                            <div className="flex flex-col items-end gap-1.5">
                              <Input
                                value={rejectionReason}
                                onChange={(e) => setRejectionReason(e.target.value)}
                                placeholder="Reason (optional)"
                                className="h-8 w-48 text-xs"
                              />
                              <div className="flex items-center gap-1.5">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="destructive"
                                  disabled={isPending}
                                  onClick={() => handleConfirmReject(lead.id)}
                                >
                                  {isPending ? "Rejecting..." : "Confirm Reject"}
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={isPending}
                                  onClick={() => {
                                    setRejectingLeadId(null);
                                    setRejectionReason("");
                                  }}
                                >
                                  Cancel
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-center justify-end gap-2">
                              <Button
                                type="button"
                                size="sm"
                                disabled={!serviceRoleConfigured}
                                onClick={() => onApproveLead(lead)}
                              >
                                <UserCheck className="h-3.5 w-3.5" />
                                Approve &amp; Register School
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setRejectingLeadId(lead.id);
                                  setRejectionReason("");
                                }}
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                Reject
                              </Button>
                            </div>
                          )
                        ) : lead.status === "registered" &&
                          lead.convertedTenantSlug ? (
                          <Button asChild variant="outline" size="sm">
                            <Link
                              href={`/tenant/${lead.convertedTenantSlug}/dashboard`}
                            >
                              School Admin
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            </Link>
                          </Button>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            Reviewed
                          </span>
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

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Partner Brokers Directory</CardTitle>
            <CardDescription>
              Provisioned sales partners eligible to submit school onboarding
              requests. Brokers cannot sign up publicly or edit campuses.
            </CardDescription>
          </div>
          {serviceRoleConfigured ? <CreateBrokerDialog /> : null}
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <Input
              value={brokerSearch}
              onChange={(e) => setBrokerSearch(e.target.value)}
              placeholder="Search broker by name, email, city, or code..."
              className="pl-9"
            />
          </div>

          <div className="rounded-lg border border-border bg-card overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Broker Account</TableHead>
                  <TableHead>Contact &amp; City</TableHead>
                  <TableHead>Referral Code</TableHead>
                  <TableHead>Commission</TableHead>
                  <TableHead>Pipeline</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Manage</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredBrokers.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={7}
                      className="py-10 text-center text-sm text-muted-foreground"
                    >
                      No Partner Brokers provisioned yet. Click{" "}
                      <span className="font-medium text-foreground">
                        Create Broker Account
                      </span>{" "}
                      above to issue partner credentials.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredBrokers.map((broker) => (
                    <TableRow key={broker.id}>
                      <TableCell>
                        <div className="space-y-0.5">
                          <p className="font-medium text-foreground">
                            {broker.full_name}
                          </p>
                          <p className="font-mono text-xs text-muted-foreground">
                            {broker.email}
                          </p>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="space-y-0.5">
                          <p className="font-mono text-xs">{broker.phone}</p>
                          <p className="text-xs text-muted-foreground">
                            {broker.city}
                            {broker.cnic ? ` · CNIC ${broker.cnic}` : ""}
                          </p>
                        </div>
                      </TableCell>
                      <TableCell>
                        <code className="rounded bg-muted px-2 py-0.5 font-mono text-xs font-semibold text-foreground">
                          {broker.referral_code}
                        </code>
                      </TableCell>
                      <TableCell className="font-mono text-xs tabular-nums">
                        {broker.commission_percent}%
                      </TableCell>
                      <TableCell className="font-mono text-xs tabular-nums">
                        <span className="text-foreground">
                          {broker.registeredSchoolsCount} schools
                        </span>
                        <span className="text-muted-foreground">
                          {" "}
                          · {broker.leadsCount} leads ({broker.pendingLeadsCount}{" "}
                          pending)
                        </span>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            broker.status === "active" ? "success" : "destructive"
                          }
                        >
                          {broker.status === "active" ? "Active" : "Suspended"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <EditBrokerDialog broker={broker} />
                          <Button asChild variant="outline" size="sm">
                            <Link href={`/broker?brokerId=${broker.id}`}>
                              Inspect
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            </Link>
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

