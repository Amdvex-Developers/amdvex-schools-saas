import { Building2, Coins, Lock, MessageSquare, Users } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatPKR } from "@/lib/pk-format";
import type { PlatformMetrics } from "@/lib/super-admin/schemas";

export function SuperAdminMetricsCards({
  metrics,
}: {
  metrics: PlatformMetrics;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Card>
        <CardHeader className="pb-2">
          <CardDescription className="flex items-center justify-between">
            <span>Total Schools</span>
            <Building2 className="h-4 w-4 text-primary" />
          </CardDescription>
          <CardTitle className="text-3xl tabular-nums">
            {metrics.totalSchools}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2 text-xs text-muted-foreground">
          <span className="text-emerald-700 font-medium">
            {metrics.activeSchools} active
          </span>
          <span>•</span>
          <span className="text-amber-700 font-medium">
            {metrics.trialSchools} trial
          </span>
          <span>•</span>
          <span className="text-red-700 font-medium flex items-center gap-1">
            <Lock className="h-3 w-3" />
            {metrics.lockedSchools} locked
          </span>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardDescription className="flex items-center justify-between">
            <span>Active Students</span>
            <Users className="h-4 w-4 text-primary" />
          </CardDescription>
          <CardTitle className="text-3xl tabular-nums">
            {metrics.totalActiveStudents.toLocaleString("en-PK")}
          </CardTitle>
        </CardHeader>
        <CardContent className="text-xs text-muted-foreground">
          Enrolled across all active &amp; trial campuses
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardDescription className="flex items-center justify-between">
            <span>Monthly Recurring Revenue</span>
            <Coins className="h-4 w-4 text-primary" />
          </CardDescription>
          <CardTitle className="text-3xl tabular-nums">
            {formatPKR(metrics.monthlyRecurringRevenuePkr)}
          </CardTitle>
        </CardHeader>
        <CardContent className="text-xs text-muted-foreground">
          +{formatPKR(metrics.trialPipelineMrrPkr)} potential from active trials
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardDescription className="flex items-center justify-between">
            <span>SMS / WhatsApp Balances</span>
            <MessageSquare className="h-4 w-4 text-primary" />
          </CardDescription>
          <CardTitle className="text-2xl tabular-nums">
            {metrics.totalSmsCredits.toLocaleString("en-PK")} /{" "}
            {metrics.totalWhatsappCredits.toLocaleString("en-PK")}
          </CardTitle>
        </CardHeader>
        <CardContent className="text-xs text-muted-foreground">
          Remaining platform SMS &amp; WhatsApp credits
        </CardContent>
      </Card>
    </div>
  );
}

