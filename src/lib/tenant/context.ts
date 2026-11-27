import "server-only";
import { cache } from "react";
import { cacheLife, cacheTag } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import {
  getSupabasePublicEnv,
  hasServiceRoleEnv,
  hasSupabaseEnv,
} from "@/lib/env";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "@/lib/supabase/server";
import type {
  PublicTenantBranding,
  SubscriptionPlan,
  Tenant,
} from "@/types/database";

export const DEFAULT_FALLBACK_PLANS: SubscriptionPlan[] = [
  {
    id: "fallback-starter",
    code: "starter",
    name: "Starter Campus",
    description:
      "Built for emerging primary & middle schools transitioning off paper registers.",
    monthly_price_pkr: 4500,
    max_students: 250,
    max_staff: 25,
    monthly_sms_quota: 1000,
    monthly_whatsapp_quota: 500,
    features: {
      qr_certificates: true,
      counter_cash_pos: true,
      jazzcash_easypaisa: false,
      evening_shift: false,
    },
    is_active: true,
    sort_order: 1,
  },
  {
    id: "fallback-growth",
    code: "growth",
    name: "Growth Academy",
    description:
      "Morning & Evening shifts, JazzCash & EasyPaisa online challans, and kinship discounts.",
    monthly_price_pkr: 9500,
    max_students: 800,
    max_staff: 75,
    monthly_sms_quota: 4000,
    monthly_whatsapp_quota: 2500,
    features: {
      qr_certificates: true,
      counter_cash_pos: true,
      jazzcash_easypaisa: true,
      evening_shift: true,
    },
    is_active: true,
    sort_order: 2,
  },
  {
    id: "fallback-enterprise",
    code: "enterprise",
    name: "Flagship Network",
    description:
      "High-volume campuses with priority WhatsApp/Branded SMS routing and expanded student limits.",
    monthly_price_pkr: 18000,
    max_students: 2500,
    max_staff: 200,
    monthly_sms_quota: 12000,
    monthly_whatsapp_quota: 8000,
    features: {
      qr_certificates: true,
      counter_cash_pos: true,
      jazzcash_easypaisa: true,
      evening_shift: true,
      priority_support: true,
    },
    is_active: true,
    sort_order: 3,
  },
];

function createStatelessAnonClient() {
  const { url, anonKey } = getSupabasePublicEnv();
  return createClient(url, anonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

async function fetchCachedPublicPlans(): Promise<SubscriptionPlan[] | null> {
  "use cache";
  cacheLife("hours");
  cacheTag("subscription-plans");

  const supabase = createStatelessAnonClient();
  const { data, error } = await supabase
    .from("subscription_plans")
    .select("*")
    .eq("is_active", true)
    .order("sort_order", { ascending: true });

  if (error || !data || data.length === 0) {
    return null;
  }

  return data as SubscriptionPlan[];
}

export const getPublicSubscriptionPlans = cache(
  async (): Promise<SubscriptionPlan[]> => {
    if (!hasSupabaseEnv()) {
      return DEFAULT_FALLBACK_PLANS;
    }

    try {
      const livePlans = await fetchCachedPublicPlans();
      return livePlans ?? DEFAULT_FALLBACK_PLANS;
    } catch {
      return DEFAULT_FALLBACK_PLANS;
    }
  }
);

async function fetchCachedPublicTenantBranding(
  normalizedSlug: string
): Promise<PublicTenantBranding | null> {
  "use cache";
  cacheLife("minutes");
  cacheTag(`tenant-branding-${normalizedSlug}`);

  const supabase = createStatelessAnonClient();
  const { data, error } = await supabase.rpc("get_public_tenant_branding", {
    p_slug: normalizedSlug,
  });

  if (error || !data || data.length === 0) {
    return null;
  }

  return data[0] as PublicTenantBranding;
}

export const getPublicTenantBranding = cache(
  async (slug: string): Promise<PublicTenantBranding | null> => {
    const normalized = slug.trim().toLowerCase();
    if (!hasSupabaseEnv()) {
      return null;
    }

    try {
      return await fetchCachedPublicTenantBranding(normalized);
    } catch {
      return null;
    }
  }
);

export const getTenantBySlug = cache(
  async (slug: string): Promise<Tenant | null> => {
    const normalized = slug.trim().toLowerCase();
    if (!hasSupabaseEnv()) {
      return null;
    }

    // Prefer service role on server-side routing/guard verification so we can
    // inspect suspended/expired tenant states accurately before granting access.
    if (hasServiceRoleEnv()) {
      const admin = createSupabaseAdminClient();
      const { data, error } = await admin
        .from("tenants")
        .select("*")
        .eq("slug", normalized)
        .maybeSingle();

      if (error || !data) return null;
      return data as Tenant;
    }

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("tenants")
      .select("*")
      .eq("slug", normalized)
      .maybeSingle();

    if (error || !data) return null;
    return data as Tenant;
  }
);

