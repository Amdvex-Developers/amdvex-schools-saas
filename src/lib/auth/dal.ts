import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect, notFound } from "next/navigation";
import { hasServiceRoleEnv, hasSupabaseEnv } from "@/lib/env";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "@/lib/supabase/server";
import { getTenantBySlug } from "@/lib/tenant/context";
import { buildTenantPortalEntryUrl, toTenantHref } from "@/lib/tenant/host";
import {
  getRequestOriginInfo,
  getTenantBasePath,
} from "@/lib/tenant/server-routing";
import {
  evaluateSubscriptionStatus,
  getRoleHomePath,
  type SubscriptionEvaluation,
} from "@/lib/tenant/subscription";
import type {
  Broker,
  SchoolRole,
  Tenant,
  TenantMembership,
  UserProfile,
} from "@/types/database";

export interface AuthenticatedSuperAdminContext {
  userId: string;
  email: string | null;
  profile: UserProfile;
}

export interface AuthenticatedBrokerContext {
  userId: string;
  email: string | null;
  profile: UserProfile;
  broker: Broker | null;
  isSuperAdminPreview: boolean;
}

export interface AuthenticatedTenantContext {
  userId: string;
  email: string | null;
  profile: UserProfile;
  tenant: Tenant;
  membership: TenantMembership;
  subscription: SubscriptionEvaluation;
  isSuperAdminImpersonating?: boolean;
}

export const getSessionUser = cache(
  async (): Promise<{ id: string; email: string | null } | null> => {
    if (!hasSupabaseEnv()) {
      return null;
    }

    const cookieStore = await cookies();
    const hasAuthCookie = cookieStore
      .getAll()
      .some((c) => c.name.includes("-auth-token"));
    if (!hasAuthCookie) {
      return null;
    }

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.getClaims();
    const sub = data?.claims?.sub;
    if (error || typeof sub !== "string" || !sub) {
      return null;
    }

    return {
      id: sub,
      email: typeof data.claims.email === "string" ? data.claims.email : null,
    };
  }
);

export const getUserProfile = cache(
  async (userId: string): Promise<UserProfile | null> => {
    if (!hasSupabaseEnv()) {
      return null;
    }

    const client = hasServiceRoleEnv()
      ? createSupabaseAdminClient()
      : await createSupabaseServerClient();
    const { data, error } = await client
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .maybeSingle();

    if (error || !data) return null;
    return data as UserProfile;
  }
);

export const getBrokerByUserId = cache(
  async (userId: string): Promise<Broker | null> => {
    if (!hasSupabaseEnv()) {
      return null;
    }

    const client = hasServiceRoleEnv()
      ? createSupabaseAdminClient()
      : await createSupabaseServerClient();
    const { data, error } = await client
      .from("brokers")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();

    if (error || !data) return null;
    return {
      ...(data as Broker),
      commission_percent: Number((data as Broker).commission_percent),
    };
  }
);

export const getBrokerById = cache(
  async (brokerId: string): Promise<Broker | null> => {
    if (!hasSupabaseEnv()) {
      return null;
    }

    const client = hasServiceRoleEnv()
      ? createSupabaseAdminClient()
      : await createSupabaseServerClient();
    const { data, error } = await client
      .from("brokers")
      .select("*")
      .eq("id", brokerId)
      .maybeSingle();

    if (error || !data) return null;
    return {
      ...(data as Broker),
      commission_percent: Number((data as Broker).commission_percent),
    };
  }
);

export async function requireSuperAdmin(
  nextPath = "/super-admin"
): Promise<AuthenticatedSuperAdminContext> {
  const user = await getSessionUser();
  if (!user) {
    redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  }

  const profile = await getUserProfile(user.id);
  if (!profile?.is_super_admin) {
    redirect("/unauthorized");
  }

  return {
    userId: user.id,
    email: user.email ?? null,
    profile,
  };
}

export async function requireBrokerSession(options?: {
  inspectBrokerId?: string;
}): Promise<AuthenticatedBrokerContext> {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login?next=/broker");
  }

  const profile = await getUserProfile(user.id);
  if (!profile) {
    redirect("/unauthorized");
  }

  if (profile.is_super_admin) {
    let broker: Broker | null = null;
    if (options?.inspectBrokerId) {
      broker = await getBrokerById(options.inspectBrokerId);
    } else if (hasServiceRoleEnv()) {
      const admin = createSupabaseAdminClient();
      const { data } = await admin
        .from("brokers")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (data) {
        broker = {
          ...(data as Broker),
          commission_percent: Number((data as Broker).commission_percent),
        };
      }
    }

    return {
      userId: user.id,
      email: user.email ?? null,
      profile,
      broker,
      isSuperAdminPreview: true,
    };
  }

  const broker = await getBrokerByUserId(user.id);
  if (!broker || broker.status !== "active") {
    redirect("/unauthorized");
  }

  return {
    userId: user.id,
    email: user.email ?? null,
    profile,
    broker,
    isSuperAdminPreview: false,
  };
}

export const getTenantMembershipForUser = cache(
  async (
    tenantId: string,
    userId: string
  ): Promise<TenantMembership | null> => {
    if (!hasSupabaseEnv()) {
      return null;
    }

    const client = hasServiceRoleEnv()
      ? createSupabaseAdminClient()
      : await createSupabaseServerClient();
    const { data, error } = await client
      .from("tenant_memberships")
      .select("*")
      .eq("tenant_id", tenantId)
      .eq("user_id", userId)
      .eq("is_active", true)
      .maybeSingle();

    if (error || !data) return null;
    return data as TenantMembership;
  }
);

export async function requireTenantSession(
  slug: string,
  options: {
    allowedRoles?: SchoolRole[];
    allowWhenLocked?: boolean;
    nextPath?: string;
  } = {}
): Promise<AuthenticatedTenantContext> {
  const [tenant, user, basePath] = await Promise.all([
    getTenantBySlug(slug),
    getSessionUser(),
    getTenantBasePath(slug),
  ]);

  if (!tenant) {
    notFound();
  }

  if (!user) {
    const resolvedNext = options.nextPath
      ? toTenantHref(options.nextPath, `/tenant/${tenant.slug}`)
      : `/tenant/${tenant.slug}/dashboard`;
    const nextQuery = resolvedNext
      ? `?next=${encodeURIComponent(resolvedNext)}`
      : "";
    redirect(`/login${nextQuery}`);
  }

  const [profile, membership] = await Promise.all([
    getUserProfile(user.id),
    getTenantMembershipForUser(tenant.id, user.id),
  ]);

  if (!profile) {
    redirect("/unauthorized");
  }

  const subscription = evaluateSubscriptionStatus(tenant);

  // Exclusive Super Admin cross-campus visibility: can enter any school workspace cleanly
  if (profile.is_super_admin) {
    const syntheticMembership: TenantMembership = membership ?? {
      id: `super-admin-${tenant.id}`,
      tenant_id: tenant.id,
      user_id: user.id,
      role: "school_admin",
      is_active: true,
      employee_code: "PLATFORM-ADMIN",
      designation: "Platform Super Admin",
    };

    return {
      userId: user.id,
      email: user.email ?? null,
      profile,
      tenant,
      membership: syntheticMembership,
      subscription,
      isSuperAdminImpersonating: !membership,
    };
  }

  if (!membership) {
    redirect(toTenantHref("/unauthorized", basePath));
  }

  if (subscription.isLocked && !options.allowWhenLocked) {
    redirect(toTenantHref("/subscription-locked", basePath));
  }

  if (
    options.allowedRoles &&
    options.allowedRoles.length > 0 &&
    !options.allowedRoles.includes(membership.role)
  ) {
    redirect(toTenantHref(getRoleHomePath(membership.role), basePath));
  }

  return {
    userId: user.id,
    email: user.email ?? null,
    profile,
    tenant,
    membership,
    subscription,
    isSuperAdminImpersonating: false,
  };
}

/**
 * Resolves the exact authenticated landing route for the single unified `/login`:
 * - `super_admin` -> `/super-admin`
 * - active `broker` -> `/broker`
 * - school user (`school_admin | accountant | teacher | parent`) -> `/tenant/[slug]/dashboard`
 */
export async function resolveAuthenticatedHomeDestination(
  userId: string,
  preferredNextPath?: string | null
): Promise<{ destination?: string; error?: string }> {
  const [profile, broker, origin] = await Promise.all([
    getUserProfile(userId),
    getBrokerByUserId(userId),
    getRequestOriginInfo(),
  ]);

  const cleanNext =
    preferredNextPath &&
    preferredNextPath.startsWith("/") &&
    !preferredNextPath.startsWith("//") &&
    preferredNextPath !== "/login"
      ? preferredNextPath
      : null;

  if (profile?.is_super_admin) {
    return { destination: cleanNext ?? "/super-admin" };
  }

  if (broker) {
    if (broker.status !== "active") {
      return {
        error:
          "Your broker account has been suspended. Contact platform administrator.",
      };
    }
    return {
      destination:
        cleanNext && cleanNext.startsWith("/broker") ? cleanNext : "/broker",
    };
  }

  if (profile?.role === "broker") {
    return {
      error:
        "Partner Broker profile is missing or inactive. Contact platform administrator.",
    };
  }

  const client = hasServiceRoleEnv()
    ? createSupabaseAdminClient()
    : await createSupabaseServerClient();

  const { data: memberships } = await client
    .from("tenant_memberships")
    .select(
      "tenant_id, role, is_active, created_at, tenants(id, slug, status, subscription_ends_at, trial_ends_at, suspension_reason)"
    )
    .eq("user_id", userId)
    .eq("is_active", true)
    .order("created_at", { ascending: false });

  type MembershipJoined = {
    tenant_id: string;
    role: SchoolRole;
    is_active: boolean;
    tenants:
      | Pick<
          Tenant,
          | "id"
          | "slug"
          | "status"
          | "subscription_ends_at"
          | "trial_ends_at"
          | "suspension_reason"
        >
      | Pick<
          Tenant,
          | "id"
          | "slug"
          | "status"
          | "subscription_ends_at"
          | "trial_ends_at"
          | "suspension_reason"
        >[]
      | null;
  };

  const rows = ((memberships ?? []) as unknown as MembershipJoined[]).filter(
    (m) => {
      const t = Array.isArray(m.tenants) ? m.tenants[0] : m.tenants;
      return Boolean(t?.slug);
    }
  );

  if (rows.length === 0) {
    return {
      error:
        "No active school or partner workspace is assigned to this account. Contact your administrator.",
    };
  }

  const preferredRow =
    (profile?.default_tenant_id
      ? rows.find((r) => r.tenant_id === profile.default_tenant_id)
      : undefined) ?? rows[0];

  const tenant = Array.isArray(preferredRow.tenants)
    ? preferredRow.tenants[0]
    : preferredRow.tenants;

  if (!tenant) {
    return { error: "Assigned school workspace could not be found." };
  }

  const sub = evaluateSubscriptionStatus(tenant);
  const subPath = sub.isLocked ? "/subscription-locked" : "/dashboard";

  // Allow deep link back to user's own tenant route if specified
  if (
    !sub.isLocked &&
    cleanNext &&
    cleanNext.startsWith(`/tenant/${tenant.slug}/`) &&
    !cleanNext.endsWith("/login")
  ) {
    return {
      destination: origin.useSubdomains
        ? buildTenantPortalEntryUrl({
            slug: tenant.slug,
            path: cleanNext.slice(`/tenant/${tenant.slug}`.length) || "/dashboard",
            activeHost: origin.activeHost,
            configuredRootDomain: origin.configuredRootDomain,
            protocol: origin.protocol,
          })
        : cleanNext,
    };
  }

  if (origin.useSubdomains) {
    return {
      destination: buildTenantPortalEntryUrl({
        slug: tenant.slug,
        path: subPath,
        activeHost: origin.activeHost,
        configuredRootDomain: origin.configuredRootDomain,
        protocol: origin.protocol,
      }),
    };
  }

  return {
    destination: `/tenant/${tenant.slug}${subPath}`,
  };
}
