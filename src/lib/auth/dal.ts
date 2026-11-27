import "server-only";
import { cache } from "react";
import { redirect, notFound } from "next/navigation";
import { hasSupabaseEnv } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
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

export const getSessionUser = cache(async () => {
  if (!hasSupabaseEnv()) {
    return null;
  }
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return null;
  return user;
});

export const getUserProfile = cache(
  async (userId: string): Promise<UserProfile | null> => {
    if (!hasSupabaseEnv()) {
      return null;
    }
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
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

export async function getTenantMembershipForUser(
  tenantId: string,
  userId: string
): Promise<TenantMembership | null> {
  if (!hasSupabaseEnv()) {
    return null;
  }
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("tenant_memberships")
    .select("*")
    .eq("tenant_id", tenantId)
    .eq("user_id", userId)
    .eq("is_active", true)
    .maybeSingle();

  if (error || !data) return null;
  return data as TenantMembership;
}

export async function requireTenantSession(
  slug: string,
  options: {
    allowedRoles?: SchoolRole[];
    allowWhenLocked?: boolean;
    nextPath?: string;
  } = {}
): Promise<AuthenticatedTenantContext> {
  const tenant = await getTenantBySlug(slug);
  if (!tenant) {
    notFound();
  }

  const basePath = await getTenantBasePath(slug);

  const user = await getSessionUser();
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

