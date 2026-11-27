"use server";

import { redirect } from "next/navigation";
import * as z from "zod";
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

export async function signInSuperAdminAction(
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

  const nextPathRaw = String(formData.get("next") || "/super-admin");
  const nextPath = nextPathRaw.startsWith("/") ? nextPathRaw : "/super-admin";

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error || !data.user) {
    return { error: error?.message || "Invalid email or password." };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("is_super_admin")
    .eq("id", data.user.id)
    .maybeSingle();

  if (!profile?.is_super_admin) {
    await supabase.auth.signOut();
    return {
      error:
        "This portal is restricted to platform Super Admins. School users should sign in on their school subdomain.",
    };
  }

  redirect(nextPath);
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
    return { error: "School workspace not found for this subdomain." };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error || !data.user) {
    return { error: error?.message || "Invalid email or password." };
  }

  // Strictly verify the user holds an active membership in THIS school tenant
  const { data: membership } = await supabase
    .from("tenant_memberships")
    .select("role, is_active")
    .eq("tenant_id", tenant.id)
    .eq("user_id", data.user.id)
    .eq("is_active", true)
    .maybeSingle();

  if (!membership) {
    await supabase.auth.signOut();
    return {
      error: `Your account does not have active access to ${tenant.name}.`,
    };
  }

  const basePath = await getTenantBasePath(tenantSlug);

  // Enforce subscription status immediately upon school login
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

