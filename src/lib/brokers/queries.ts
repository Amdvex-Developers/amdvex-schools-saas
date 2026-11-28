import "server-only";
import type { AuthenticatedBrokerContext } from "@/lib/auth/dal";
import { hasServiceRoleEnv } from "@/lib/env";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "@/lib/supabase/server";
import type {
  Broker,
  BrokerLead,
  BrokerLeadStatus,
  BrokerReferredSchoolStatus,
} from "@/types/database";

export interface BrokerSummaryRow extends Broker {
  leadsCount: number;
  pendingLeadsCount: number;
  registeredSchoolsCount: number;
}

export interface BrokerLeadJoinedRow extends BrokerLead {
  brokerName: string;
  brokerReferralCode: string;
  convertedTenantName: string | null;
  convertedTenantSlug: string | null;
}

export interface SuperAdminBrokersOverview {
  brokers: BrokerSummaryRow[];
  leads: BrokerLeadJoinedRow[];
}

export interface BrokerPortalData {
  broker: Broker | null;
  leads: BrokerLead[];
  referredSchools: BrokerReferredSchoolStatus[];
  allBrokersForPreview: Array<Pick<Broker, "id" | "full_name" | "referral_code" | "status">>;
}

export async function getSuperAdminBrokersAndLeads(): Promise<SuperAdminBrokersOverview> {
  if (!hasServiceRoleEnv()) {
    return { brokers: [], leads: [] };
  }

  const admin = createSupabaseAdminClient();
  const [brokersRes, leadsRes, referredRes] = await Promise.all([
    admin.from("brokers").select("*").order("created_at", { ascending: false }),
    admin
      .from("broker_leads")
      .select("*, brokers(full_name, referral_code), tenants(name, slug)")
      .order("created_at", { ascending: false })
      .limit(200),
    admin
      .from("tenants")
      .select("id, referred_by_broker_id")
      .not("referred_by_broker_id", "is", null),
  ]);

  if (brokersRes.error || leadsRes.error) {
    // Gracefully handle environments before migration 0008 is applied
    return { brokers: [], leads: [] };
  }

  const rawBrokers = (brokersRes.data ?? []) as Broker[];
  const rawReferred = (referredRes.data ?? []) as Array<{
    id: string;
    referred_by_broker_id: string | null;
  }>;

  type LeadQueryRow = BrokerLead & {
    brokers?: { full_name: string; referral_code: string } | null;
    tenants?: { name: string; slug: string } | null;
  };
  const rawLeads = (leadsRes.data ?? []) as unknown as LeadQueryRow[];

  const leadTotals = new Map<string, { total: number; pending: number }>();
  for (const lead of rawLeads) {
    const entry = leadTotals.get(lead.broker_id) ?? { total: 0, pending: 0 };
    entry.total += 1;
    if (lead.status === "pending_review") {
      entry.pending += 1;
    }
    leadTotals.set(lead.broker_id, entry);
  }

  const schoolCounts = new Map<string, number>();
  for (const row of rawReferred) {
    if (row.referred_by_broker_id) {
      schoolCounts.set(
        row.referred_by_broker_id,
        (schoolCounts.get(row.referred_by_broker_id) ?? 0) + 1
      );
    }
  }

  const brokers: BrokerSummaryRow[] = rawBrokers.map((b) => {
    const stats = leadTotals.get(b.id) ?? { total: 0, pending: 0 };
    return {
      ...b,
      commission_percent: Number(b.commission_percent),
      leadsCount: stats.total,
      pendingLeadsCount: stats.pending,
      registeredSchoolsCount: schoolCounts.get(b.id) ?? 0,
    };
  });

  const leads: BrokerLeadJoinedRow[] = rawLeads.map((l) => {
    const brokerRel = Array.isArray(l.brokers) ? l.brokers[0] : l.brokers;
    const tenantRel = Array.isArray(l.tenants) ? l.tenants[0] : l.tenants;
    return {
      id: l.id,
      broker_id: l.broker_id,
      school_name: l.school_name,
      city: l.city,
      principal_name: l.principal_name,
      principal_phone: l.principal_phone,
      approx_students: l.approx_students,
      notes: l.notes,
      status: l.status as BrokerLeadStatus,
      converted_tenant_id: l.converted_tenant_id,
      reviewed_by: l.reviewed_by,
      reviewed_at: l.reviewed_at,
      rejection_reason: l.rejection_reason,
      created_at: l.created_at,
      updated_at: l.updated_at,
      brokerName: brokerRel?.full_name ?? "Partner Broker",
      brokerReferralCode: brokerRel?.referral_code ?? "—",
      convertedTenantName: tenantRel?.name ?? null,
      convertedTenantSlug: tenantRel?.slug ?? null,
    };
  });

  return { brokers, leads };
}

export async function getBrokerPortalData(
  ctx: AuthenticatedBrokerContext
): Promise<BrokerPortalData> {
  if (ctx.isSuperAdminPreview && hasServiceRoleEnv()) {
    const admin = createSupabaseAdminClient();
    const { data: allBrokersData } = await admin
      .from("brokers")
      .select("id, full_name, referral_code, status")
      .order("full_name", { ascending: true });

    const allBrokersForPreview = (allBrokersData ?? []) as Array<
      Pick<Broker, "id" | "full_name" | "referral_code" | "status">
    >;

    if (!ctx.broker) {
      return {
        broker: null,
        leads: [],
        referredSchools: [],
        allBrokersForPreview,
      };
    }

    const [leadsRes, schoolsRes] = await Promise.all([
      admin
        .from("broker_leads")
        .select("*")
        .eq("broker_id", ctx.broker.id)
        .order("created_at", { ascending: false })
        .limit(100),
      admin
        .from("tenants")
        .select(
          "id, name, city, status, referral_code_used, created_at, subscription_plans(name)"
        )
        .eq("referred_by_broker_id", ctx.broker.id)
        .order("created_at", { ascending: false }),
    ]);

    type TenantSummaryJoin = {
      id: string;
      name: string;
      city: string;
      status: BrokerReferredSchoolStatus["status"];
      referral_code_used: string | null;
      created_at: string;
      subscription_plans?: { name: string } | { name: string }[] | null;
    };

    const referredSchools: BrokerReferredSchoolStatus[] = (
      (schoolsRes.data ?? []) as unknown as TenantSummaryJoin[]
    ).map((row) => {
      const planRel = Array.isArray(row.subscription_plans)
        ? row.subscription_plans[0]
        : row.subscription_plans;
      return {
        id: row.id,
        school_name: row.name,
        city: row.city,
        plan_name: planRel?.name ?? "Standard",
        status: row.status,
        referral_code_used: row.referral_code_used,
        created_at: row.created_at,
      };
    });

    return {
      broker: ctx.broker,
      leads: (leadsRes.data ?? []) as BrokerLead[],
      referredSchools,
      allBrokersForPreview,
    };
  }

  // Strictly use user's RLS-enforced client on broker session (zero admin bypass)
  const supabase = await createSupabaseServerClient();
  if (!ctx.broker) {
    return {
      broker: null,
      leads: [],
      referredSchools: [],
      allBrokersForPreview: [],
    };
  }

  const [leadsRes, referredRes] = await Promise.all([
    supabase
      .from("broker_leads")
      .select("*")
      .eq("broker_id", ctx.broker.id)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.rpc("get_broker_referred_schools"),
  ]);

  return {
    broker: ctx.broker,
    leads: (leadsRes.data ?? []) as BrokerLead[],
    referredSchools:
      (referredRes.data as BrokerReferredSchoolStatus[] | null) ?? [],
    allBrokersForPreview: [],
  };
}

