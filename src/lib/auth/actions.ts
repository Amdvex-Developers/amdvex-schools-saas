"use server";

import { redirect } from "next/navigation";
import * as z from "zod";
import { resolveAuthenticatedHomeDestination } from "@/lib/auth/dal";
import { hasSupabaseEnv } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getTenantBySlug } from "@/lib/tenant/context";
import { toTenantHref } from "@/lib/tenant/host";
import { getTenantBasePath } from "@/lib/tenant/server-routing";
import {
  evaluateSubscriptionStatus,
  getRoleHomePath,
} from "@/lib/tenant/subscription";
import type { SchoolRole } from "@/types/database";

const LoginSchema = z.object({
  email: z.email({ error: "Enter a valid email address." }).trim(),
  password: z
    .string()
    .min(6, { error: "Password must be at least 6 characters." }),
});

export interface AuthFormState {
  error?: string;
  fieldErrors?: {
    email?: string[];
    password?: string[];
  };
}

/**
 * Single Unified Login for Super Admin, Brokers, School Admins, Accountants, Teachers, and Parents.
 * Automatically resolves user role and routes to the isolated destination.
 */
export async function signInUnifiedAction(
  _prevState: AuthFormState,
  formData: FormData
): Promise<AuthFormState> {
  if (!hasSupabaseEnv()) {
    return {
      error:
        "Supabase credentials are not configured yet. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local.",
    };
  }

  const parsed = LoginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    const flat = z.flattenError(parsed.error);
    return {
      fieldErrors: {
        email: flat.fieldErrors.email,
        password: flat.fieldErrors.password,
      },
    };
  }

  const nextPathRaw = String(formData.get("next") || "").trim();

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error || !data.user) {
    return { error: error?.message || "Invalid email or password." };
  }

  const resolved = await resolveAuthenticatedHomeDestination(
    data.user.id,
    nextPathRaw || null
  );

  if (resolved.error || !resolved.destination) {
    await supabase.auth.signOut();
    return {
      error:
        resolved.error ||
        "Your account does not have an active role assignment.",
    };
  }

  redirect(resolved.destination);
}

export async function signInSuperAdminAction(
  prevState: AuthFormState,
  formData: FormData
): Promise<AuthFormState> {
  return signInUnifiedAction(prevState, formData);
}

export async function signInTenantAction(
  tenantSlug: string,
  _prevState: AuthFormState,
  formData: FormData
): Promise<AuthFormState> {
  if (!hasSupabaseEnv()) {
    return {
      error:
        "Supabase credentials are not configured yet. Configure .env.local and run database migrations first.",
    };
  }

  const parsed = LoginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    const flat = z.flattenError(parsed.error);
    return {
      fieldErrors: {
        email: flat.fieldErrors.email,
        password: flat.fieldErrors.password,
      },
    };
  }

  const tenant = await getTenantBySlug(tenantSlug);
  if (!tenant) {
    return { error: "School workspace not found for this campus." };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error || !data.user) {
    return { error: error?.message || "Invalid email or password." };
  }

  const [{ data: profile }, { data: membership }] = await Promise.all([
    supabase
      .from("profiles")
      .select("is_super_admin")
      .eq("id", data.user.id)
      .maybeSingle(),
    supabase
      .from("tenant_memberships")
      .select("role, is_active")
      .eq("tenant_id", tenant.id)
      .eq("user_id", data.user.id)
      .eq("is_active", true)
      .maybeSingle(),
  ]);

  const basePath = await getTenantBasePath(tenantSlug);

  if (profile?.is_super_admin) {
    redirect(toTenantHref("/dashboard", basePath));
  }

  if (!membership) {
    await supabase.auth.signOut();
    return {
      error: `Your account does not have active access to ${tenant.name}.`,
    };
  }

  const subscription = evaluateSubscriptionStatus(tenant);
  if (subscription.isLocked) {
    redirect(toTenantHref("/subscription-locked", basePath));
  }

  const nextPathRaw = String(formData.get("next") || "");
  const loginPath = toTenantHref("/login", basePath);
  if (
    nextPathRaw.startsWith("/") &&
    !nextPathRaw.startsWith("//") &&
    nextPathRaw !== "/login" &&
    nextPathRaw !== loginPath
  ) {
    redirect(toTenantHref(nextPathRaw, basePath));
  }

  redirect(toTenantHref(getRoleHomePath(membership.role as SchoolRole), basePath));
}

export async function signOutAction(redirectTo = "/login") {
  if (hasSupabaseEnv()) {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  }
  redirect(redirectTo.startsWith("/") ? redirectTo : "/login");
}
