import "server-only";
import {
  getSuperAdminBrokersAndLeads,
  type SuperAdminBrokersOverview,
} from "@/lib/brokers/queries";
import {
  getSuperAdminAuditLogsData,
  type AuditLogJoinedRow,
} from "@/lib/comms/queries";
import { hasServiceRoleEnv } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import {
  computePlatformMetrics,
  type PlatformMetrics,
  type SchoolWithPlan,
} from "@/lib/super-admin/schemas";
import type {
  NotificationChannel,
  SubscriptionPlan,
  Tenant,
  TenantStatus,
} from "@/types/database";

export interface CreditAllocationLog {
  id: string;
  tenant_id: string;
  channel: NotificationChannel;
  credits_delta: number;
  balance_after: number;
  reason: string;
  created_at: string;
  tenant: { name: string; slug: string } | null;
}

export interface SubscriptionLedgerEntry {
  id: string;
  tenant_id: string;
  status: TenantStatus;
  billing_cycle: string;
  price_pkr: number;
  period_start: string;
  period_end: string;
  payment_reference: string | null;
  notes: string | null;
  created_at: string;
  tenant: { name: string; slug: string } | null;
  plan: { name: string; code: string } | null;
}

export interface SuperAdminOverviewData {
  serviceRoleConfigured: boolean;
  referenceNowIso: string;
  metrics: PlatformMetrics;
  schools: SchoolWithPlan[];
  plans: SubscriptionPlan[];
  recentCredits: CreditAllocationLog[];
  recentSubscriptions: SubscriptionLedgerEntry[];
  recentAuditLogs: AuditLogJoinedRow[];
  brokersOverview: SuperAdminBrokersOverview;
}

export async function getSuperAdminOverviewData(): Promise<SuperAdminOverviewData> {
  if (!hasServiceRoleEnv()) {
    return {
      serviceRoleConfigured: false,
      referenceNowIso: "1970-01-01T00:00:00.000Z",
      metrics: {
        totalSchools: 0,
        activeSchools: 0,
        trialSchools: 0,
        lockedSchools: 0,
        totalActiveStudents: 0,
        monthlyRecurringRevenuePkr: 0,
        trialPipelineMrrPkr: 0,
        totalSmsCredits: 0,
        totalWhatsappCredits: 0,
      },
      schools: [],
      plans: [],
      recentCredits: [],
      recentSubscriptions: [],
      recentAuditLogs: [],
      brokersOverview: { brokers: [], leads: [] },
    };
  }

  const admin = createSupabaseAdminClient();

  const [
    tenantsRes,
    plansRes,
    studentsRes,
    creditsRes,
    subsRes,
    recentAuditLogs,
    brokersOverview,
  ] = await Promise.all([
    admin
      .from("tenants")
      .select("*")
      .order("created_at", { ascending: false }),
    admin
      .from("subscription_plans")
      .select("*")
      .order("sort_order", { ascending: true }),
    admin
      .from("students")
      .select("tenant_id")
      .eq("status", "active"),
    admin
      .from("credit_allocations")
      .select(
        "id, tenant_id, channel, credits_delta, balance_after, reason, created_at, tenants(name, slug)"
      )
      .order("created_at", { ascending: false })
      .limit(25),
    admin
      .from("tenant_subscriptions")
      .select(
        "id, tenant_id, status, billing_cycle, price_pkr, period_start, period_end, payment_reference, notes, created_at, tenants(name, slug), subscription_plans(name, code)"
      )
      .order("created_at", { ascending: false })
      .limit(25),
    getSuperAdminAuditLogsData(),
    getSuperAdminBrokersAndLeads(),
  ]);

  const plans = (plansRes.data ?? []) as SubscriptionPlan[];
  const planMap = new Map(plans.map((p) => [p.id, p]));

  const studentCounts = new Map<string, number>();
  for (const row of studentsRes.data ?? []) {
    const tid = (row as { tenant_id: string }).tenant_id;
    studentCounts.set(tid, (studentCounts.get(tid) ?? 0) + 1);
  }

  const schools: SchoolWithPlan[] = ((tenantsRes.data ?? []) as Tenant[]).map(
    (tenant) => ({
      ...tenant,
      plan: tenant.subscription_plan_id
        ? planMap.get(tenant.subscription_plan_id) ?? null
        : null,
      active_students_count: studentCounts.get(tenant.id) ?? 0,
    })
  );

  const recentCredits: CreditAllocationLog[] = (creditsRes.data ?? []).map(
    (row: Record<string, unknown>) => ({
      id: String(row.id),
      tenant_id: String(row.tenant_id),
      channel: row.channel as NotificationChannel,
      credits_delta: Number(row.credits_delta),
      balance_after: Number(row.balance_after),
      reason: String(row.reason),
      created_at: String(row.created_at),
      tenant: (row.tenants as { name: string; slug: string } | null) ?? null,
    })
  );

  const recentSubscriptions: SubscriptionLedgerEntry[] = (
    subsRes.data ?? []
  ).map((row: Record<string, unknown>) => ({
    id: String(row.id),
    tenant_id: String(row.tenant_id),
    status: row.status as TenantStatus,
    billing_cycle: String(row.billing_cycle),
    price_pkr: Number(row.price_pkr),
    period_start: String(row.period_start),
    period_end: String(row.period_end),
    payment_reference: row.payment_reference
      ? String(row.payment_reference)
      : null,
    notes: row.notes ? String(row.notes) : null,
    created_at: String(row.created_at),
    tenant: (row.tenants as { name: string; slug: string } | null) ?? null,
    plan:
      (row.subscription_plans as { name: string; code: string } | null) ?? null,
  }));

  const now = new Date();
  return {
    serviceRoleConfigured: true,
    referenceNowIso: now.toISOString(),
    metrics: computePlatformMetrics(schools, now),
    schools,
    plans,
    recentCredits,
    recentSubscriptions,
    recentAuditLogs,
    brokersOverview,
  };
}

