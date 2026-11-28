"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ExternalLink, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
  AllocateCreditsDialog,
  EditSchoolDialog,
  ManageSubscriptionDialog,
} from "@/components/super-admin/school-dialogs";
import { formatPKR, SHIFT_LABELS } from "@/lib/pk-format";
import type { SchoolWithPlan } from "@/lib/super-admin/schemas";
import {
  buildTenantPortalEntryUrl,
  formatTenantDisplayHost,
} from "@/lib/tenant/host";
import { evaluateSubscriptionStatus } from "@/lib/tenant/subscription";
import type { SubscriptionPlan } from "@/types/database";

export function SchoolsManagementTable({
  schools,
  plans,
  rootDomain,
  activeHost,
  protocol,
  useSubdomains = false,
  referenceNowIso,
}: {
  schools: SchoolWithPlan[];
  plans: SubscriptionPlan[];
  rootDomain: string;
  activeHost?: string;
  protocol: "http" | "https";
  useSubdomains?: boolean;
  referenceNowIso: string;
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const referenceNow = useMemo(() => new Date(referenceNowIso), [referenceNowIso]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return schools.filter((s) => {
      const evalRes = evaluateSubscriptionStatus(s, referenceNow);
      if (statusFilter === "locked" && !evalRes.isLocked) return false;
      if (statusFilter === "active" && evalRes.reason !== "active") return false;
      if (statusFilter === "trial" && evalRes.reason !== "trial") return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.slug.toLowerCase().includes(q) ||
        s.city.toLowerCase().includes(q)
      );
    });
  }, [schools, search, statusFilter, referenceNow]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by school name, slug, or city..."
            className="pl-9"
          />
        </div>
        <Select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="sm:w-48"
        >
          <option value="all">All Schools ({schools.length})</option>
          <option value="active">Active Only</option>
          <option value="trial">Trial Only</option>
          <option value="locked">Locked / Suspended</option>
        </Select>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center text-sm text-muted-foreground">
          {schools.length === 0
            ? "No schools onboarded yet. Click “Onboard New School” to provision your first campus."
            : "No schools match your current search or filter."}
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>School &amp; Subdomain</TableHead>
                <TableHead>Plan</TableHead>
                <TableHead>Students</TableHead>
                <TableHead>SMS / WA Credits</TableHead>
                <TableHead>Status &amp; Renewal</TableHead>
                <TableHead className="text-right">Controls</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((school) => {
                const sub = evaluateSubscriptionStatus(school, referenceNow);
                const maxStudents =
                  school.max_students_override ??
                  school.plan?.max_students ??
                  0;
                const portalUrl = buildTenantPortalEntryUrl({
                  slug: school.slug,
                  path: "/login",
                  activeHost,
                  configuredRootDomain: rootDomain,
                  protocol,
                });
                const displayHost = formatTenantDisplayHost({
                  slug: school.slug,
                  activeHost,
                  configuredRootDomain: rootDomain,
                  useSubdomains,
                });

                return (
                  <TableRow key={school.id}>
                    <TableCell>
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: school.primary_color }}
                          />
                          <span className="font-semibold text-foreground">
                            {school.name}
                          </span>
                          {school.referral_code_used ? (
                            <Badge variant="outline" className="font-mono text-[10px]">
                              REF: {school.referral_code_used}
                            </Badge>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <a
                            href={portalUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-mono text-primary hover:underline"
                          >
                            {displayHost}
                            <ExternalLink className="h-3 w-3" />
                          </a>
                          <span>•</span>
                          <span>
                            {school.city}, {school.province}
                          </span>
                          <span>•</span>
                          <span>
                            {school.shifts_enabled
                              .map((sh) => SHIFT_LABELS[sh].replace(" Shift", ""))
                              .join(" & ")}
                          </span>
                        </div>
                      </div>
                    </TableCell>

                    <TableCell>
                      <div className="text-sm font-medium">
                        {school.plan?.name ?? "Unassigned"}
                      </div>
                      <div className="text-xs text-muted-foreground tabular-nums">
                        {school.plan
                          ? `${formatPKR(school.plan.monthly_price_pkr)}/mo`
                          : "—"}
                      </div>
                    </TableCell>

                    <TableCell className="tabular-nums text-sm">
                      {school.active_students_count} / {maxStudents || "—"}
                    </TableCell>

                    <TableCell className="tabular-nums text-xs">
                      <div>
                        SMS:{" "}
                        <span className="font-semibold text-foreground">
                          {school.sms_credits_balance.toLocaleString("en-PK")}
                        </span>
                      </div>
                      <div>
                        WA:{" "}
                        <span className="font-semibold text-foreground">
                          {school.whatsapp_credits_balance.toLocaleString(
                            "en-PK"
                          )}
                        </span>
                      </div>
                    </TableCell>

                    <TableCell>
                      <div className="space-y-1">
                        <Badge
                          variant={
                            sub.isLocked
                              ? "destructive"
                              : sub.reason === "trial"
                                ? "warning"
                                : "success"
                          }
                        >
                          {sub.isLocked
                            ? sub.reason.replace("_", " ").toUpperCase()
                            : sub.reason === "trial"
                              ? `Trial (${sub.daysRemaining}d)`
                              : `Active (${sub.daysRemaining}d)`}
                        </Badge>
                        <p className="text-xs text-muted-foreground">
                          Ends{" "}
                          {new Date(
                            school.subscription_ends_at
                          ).toLocaleDateString("en-PK", {
                            dateStyle: "medium",
                          })}
                        </p>
                      </div>
                    </TableCell>

                    <TableCell className="text-right">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <Button asChild size="sm">
                          <Link href={`/tenant/${school.slug}/dashboard`}>
                            School Admin
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </Link>
                        </Button>
                        <ManageSubscriptionDialog school={school} plans={plans} />
                        <AllocateCreditsDialog school={school} />
                        <EditSchoolDialog school={school} />
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

