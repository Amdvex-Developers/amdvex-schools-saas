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
import { toTenantHref } from "@/lib/tenant/host";
import { getTenantBasePath } from "@/lib/tenant/server-routing";
import {
  evaluateSubscriptionStatus,
  getRoleHomePath,
  type SubscriptionEvaluation,
} from "@/lib/tenant/subscription";
import type {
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

export interface AuthenticatedTenantContext {
  userId: string;
  email: string | null;
  profile: UserProfile;
  tenant: Tenant;
  membership: TenantMembership;
  subscription: SubscriptionEvaluation;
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
      ? toTenantHref(options.nextPath, basePath)
      : "";
    const nextQuery = resolvedNext
      ? `?next=${encodeURIComponent(resolvedNext)}`
      : "";
    redirect(`${toTenantHref("/login", basePath)}${nextQuery}`);
  }

  const [profile, membership] = await Promise.all([
    getUserProfile(user.id),
    getTenantMembershipForUser(tenant.id, user.id),
  ]);

  if (!profile || !membership) {
    redirect(toTenantHref("/unauthorized", basePath));
  }

  const subscription = evaluateSubscriptionStatus(tenant);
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
  };
}

