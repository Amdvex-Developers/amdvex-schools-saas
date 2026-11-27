"use client";

import { useMemo, useState } from "react";
import {
  BarChart3,
  Download,
  FileSpreadsheet,
  ShieldAlert,
  TrendingUp,
  Users,
} from "lucide-react";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { ReportsAndAuditData } from "@/lib/comms/queries";
import { REPORT_EXPORT_META, REPORT_EXPORT_TYPES } from "@/lib/comms/schemas";
import { formatPKR } from "@/lib/pk-format";
import type { Tenant } from "@/types/database";

const CATEGORY_BADGE: Record<
  string,
  "default" | "success" | "warning" | "secondary" | "outline"
> = {
  admissions: "success",
  fees: "warning",
  academics: "default",
  comms: "secondary",
  campus: "outline",
  platform: "outline",
  system: "outline",
};

export function ReportsAuditHub({
  slug,
  tenant,
  data,
}: {
  slug: string;
  tenant: Tenant;
  data: ReportsAndAuditData;
}) {
  const [auditSearch, setAuditSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");

  const filteredAudit = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return data.auditLogs.filter((row) => {
      if (categoryFilter !== "all" && row.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        row.action.toLowerCase().includes(q) ||
        row.entity_type.toLowerCase().includes(q) ||
        row.actorName.toLowerCase().includes(q) ||
        (row.actorEmail ?? "").toLowerCase().includes(q) ||
        JSON.stringify(row.details ?? {})
          .toLowerCase()
          .includes(q)
      );
    });
  }, [data.auditLogs, auditSearch, categoryFilter]);

  const { summary } = data;

  return (
    <div className="space-y-6">
      {/* Executive Operational Metrics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <Users className="h-3.5 w-3.5 text-primary" />
              Active Enrollment
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {summary.totalActiveStudents}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {summary.totalFamilies} households • {summary.totalStaff} staff
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <TrendingUp className="h-3.5 w-3.5 text-primary" />
              Fee Collection Rate
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {summary.collectionRatePercent !== null
                ? `${summary.collectionRatePercent}%`
                : "—"}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {formatPKR(summary.collectedPkr)} / {formatPKR(summary.billedPkr)} •{" "}
            {summary.overdueVouchersCount} overdue
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <BarChart3 className="h-3.5 w-3.5 text-primary" />
              30-Day Attendance &amp; Exams
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {summary.attendanceRatePercent !== null
                ? `${summary.attendanceRatePercent}%`
                : "—"}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {summary.totalAttendanceRecords} marks • Avg exam{" "}
            {summary.averageExamPercentage !== null
              ? `${summary.averageExamPercentage}%`
              : "—"}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <ShieldAlert className="h-3.5 w-3.5 text-primary" />
              SMS / WhatsApp Delivery
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {summary.deliveredAlertsCount}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {summary.queuedAlertsCount} queued • Credits:{" "}
            {summary.smsCreditsBalance} SMS / {summary.whatsappCreditsBalance}{" "}
            WA
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="exports" className="space-y-4">
        <TabsList>
          <TabsTrigger value="exports">
            <FileSpreadsheet className="mr-1.5 h-3.5 w-3.5" />
            CSV Exports &amp; Class Analytics
          </TabsTrigger>
          <TabsTrigger value="audit">
            <ShieldAlert className="mr-1.5 h-3.5 w-3.5" />
            Security Audit Trail ({data.auditLogs.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="exports" className="space-y-6">
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {REPORT_EXPORT_TYPES.map((type) => {
              const meta = REPORT_EXPORT_META[type];
              return (
                <Card key={type} className="flex flex-col justify-between">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">{meta.label}</CardTitle>
                    <CardDescription className="text-xs">
                      {meta.description}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <Button asChild size="sm" variant="outline" className="w-full">
                      <a
                        href={`/api/reports/export?slug=${encodeURIComponent(slug)}&type=${type}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download CSV
                      </a>
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Class-Wise Operations Breakdown — {tenant.name}
              </CardTitle>
              <CardDescription className="text-xs">
                Enrollment headcount, pending fee arrears, and 30-day attendance
                by class level.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {data.classBreakdown.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No classes configured yet.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Class</TableHead>
                      <TableHead className="text-right">
                        Active Students
                      </TableHead>
                      <TableHead className="text-right">
                        Pending Fee Arrears
                      </TableHead>
                      <TableHead className="text-right">
                        30d Attendance %
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.classBreakdown.map((row) => (
                      <TableRow key={row.classId}>
                        <TableCell className="text-xs font-semibold">
                          {row.className}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs">
                          {row.activeStudents}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs">
                          {formatPKR(row.pendingFeePkr)}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs">
                          {row.attendanceRatePercent !== null
                            ? `${row.attendanceRatePercent}%`
                            : "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="audit" className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle className="text-base">
                    Immutable Campus Audit Log ({filteredAudit.length})
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Tracks admissions, fee receipts, exam result publishing,
                    template edits, and notification dispatches.
                  </CardDescription>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Input
                    value={auditSearch}
                    onChange={(e) => setAuditSearch(e.target.value)}
                    placeholder="Filter action, actor or JSON..."
                    className="h-9 w-56 text-xs"
                  />
                  <Select
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="h-9 text-xs"
                  >
                    <option value="all">All Categories</option>
                    <option value="admissions">Admissions &amp; Certs</option>
                    <option value="fees">Fees &amp; POS</option>
                    <option value="academics">Exams &amp; Attendance</option>
                    <option value="comms">SMS &amp; WhatsApp</option>
                    <option value="campus">Staff &amp; Campus</option>
                    <option value="platform">Platform / Billing</option>
                  </Select>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {filteredAudit.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No audit trail events match the selected filter.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Time</TableHead>
                      <TableHead>Category &amp; Action</TableHead>
                      <TableHead>Actor</TableHead>
                      <TableHead>Entity</TableHead>
                      <TableHead>Details</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredAudit.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="whitespace-nowrap font-mono text-[11px] text-muted-foreground">
                          {new Date(row.created_at).toLocaleString("en-PK", {
                            dateStyle: "short",
                            timeStyle: "short",
                          })}
                        </TableCell>
                        <TableCell className="text-xs">
                          <Badge
                            variant={CATEGORY_BADGE[row.category] ?? "outline"}
                            className="mr-1.5 uppercase"
                          >
                            {row.category}
                          </Badge>
                          <span className="font-mono font-medium">
                            {row.action}
                          </span>
                        </TableCell>
                        <TableCell className="text-xs">
                          <div className="font-medium">{row.actorName}</div>
                          {row.actorEmail ? (
                            <div className="text-[11px] text-muted-foreground">
                              {row.actorEmail}
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell className="font-mono text-[11px] text-muted-foreground">
                          {row.entity_type}
                        </TableCell>
                        <TableCell className="max-w-xs truncate font-mono text-[11px] text-muted-foreground">
                          {Object.keys(row.details ?? {}).length > 0
                            ? JSON.stringify(row.details)
                            : "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

