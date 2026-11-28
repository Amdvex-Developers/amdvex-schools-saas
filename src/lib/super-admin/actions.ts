"use server";

import { revalidatePath, updateTag } from "next/cache";
import * as z from "zod";
import { requireSuperAdmin } from "@/lib/auth/dal";
import { hasServiceRoleEnv } from "@/lib/env";
import { normalizePkPhone } from "@/lib/pk-format";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { provisionSchoolAndPrincipal } from "@/lib/super-admin/provisioning";
import {
  AllocateCreditsSchema,
  computePeriodEndDate,
  ManageSchoolSubscriptionSchema,
  PublicOnboardingSchema,
  SubscriptionPlanSchema,
  SuperAdminCreateSchoolSchema,
  UpdateSchoolSchema,
} from "@/lib/super-admin/schemas";
import { buildTenantPortalEntryUrl } from "@/lib/tenant/host";
import { getRequestOriginInfo } from "@/lib/tenant/server-routing";
import type {
  BillingCycle,
  SubscriptionPlan,
  TenantStatus,
  WhatsAppProviderMode,
} from "@/types/database";

export interface ActionResultState {
  success?: boolean;
  message?: string;
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  provisioned?: {
    slug: string;
    schoolName: string;
    portalUrl: string;
    loginUrl: string;
    principalEmail: string;
    planName: string;
    trialEndsAt: string;
    whatsappPhoneNumber: string;
    whatsappProviderMode: WhatsAppProviderMode;
    whatsappAutoSend: boolean;
  };
}

function parseWhatsAppFormFields(formData: FormData) {
  return {
    whatsappProviderMode:
      (String(formData.get("whatsappProviderMode") ?? "platform_managed") as
        | "platform_managed"
        | "meta_cloud_api"
        | "custom_gateway") || "platform_managed",
    whatsappPhoneNumber:
      String(formData.get("whatsappPhoneNumber") ?? "").trim() || undefined,
    whatsappMetaPhoneNumberId:
      String(formData.get("whatsappMetaPhoneNumberId") ?? "").trim() || undefined,
    whatsappMetaWabaId:
      String(formData.get("whatsappMetaWabaId") ?? "").trim() || undefined,
    whatsappCustomGatewayUrl:
      String(formData.get("whatsappCustomGatewayUrl") ?? "").trim() || undefined,
    whatsappAccessToken:
      String(formData.get("whatsappAccessToken") ?? "").trim() || undefined,
    whatsappAutoSend: formData.has("whatsappAutoSend")
      ? formData.get("whatsappAutoSend") === "on"
      : true,
  };
}

function validateWhatsAppCredentialsState(data: {
  whatsappProviderMode: WhatsAppProviderMode;
  whatsappMetaPhoneNumberId?: string;
  whatsappAccessToken?: string;
  whatsappCustomGatewayUrl?: string;
}): ActionResultState | null {
  if (
    data.whatsappProviderMode === "meta_cloud_api" &&
    (!data.whatsappMetaPhoneNumberId || !data.whatsappAccessToken)
  ) {
    return {
      error:
        "Meta Cloud API mode requires Phone Number ID and Permanent Access Token (or choose Platform Automated Router to connect later).",
    };
  }
  if (
    data.whatsappProviderMode === "custom_gateway" &&
    !data.whatsappCustomGatewayUrl
  ) {
    return {
      error: "Custom WhatsApp Bridge mode requires a Gateway URL.",
    };
  }
  return null;
}

function getCheckedShifts(formData: FormData): string[] {
  return formData
    .getAll("shiftsEnabled")
    .map((v) => String(v))
    .filter((v) => v === "morning" || v === "evening");
}

function missingServiceRoleState(): ActionResultState {
  return {
    error:
      "SUPABASE_SERVICE_ROLE_KEY is missing in .env.local. Add it from Supabase Dashboard → Project Settings → API Keys to enable mutations.",
  };
}

export async function publicOnboardSchoolAction(
  _prevState: ActionResultState,
  formData: FormData
): Promise<ActionResultState> {
  const actor = await requireSuperAdmin("/onboarding");
  if (!hasServiceRoleEnv()) return missingServiceRoleState();

  const parsed = PublicOnboardingSchema.safeParse({
    planId: formData.get("planId"),
    schoolName: formData.get("schoolName"),
    slug: formData.get("slug"),
    city: formData.get("city"),
    province: formData.get("province"),
    address: formData.get("address") || undefined,
    schoolPhone: formData.get("schoolPhone"),
    schoolEmail: formData.get("schoolEmail"),
    shiftsEnabled: getCheckedShifts(formData),
    primaryColor: formData.get("primaryColor") || "#065F46",
    principalName: formData.get("principalName"),
    principalEmail: formData.get("principalEmail"),
    principalPhone: formData.get("principalPhone"),
    principalCnic: formData.get("principalCnic") || undefined,
    principalPassword: formData.get("principalPassword"),
    ...parseWhatsAppFormFields(formData),
  });

  if (!parsed.success) {
    return {
      error: "Please fix the highlighted fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  const waError = validateWhatsAppCredentialsState(parsed.data);
  if (waError) return waError;

  const res = await provisionSchoolAndPrincipal(
    {
      ...parsed.data,
      initialStatus: "trial",
      billingCycle: "monthly",
    },
    { mode: "super_admin", actorUserId: actor.userId }
  );

  if (res.error || !res.data) {
    return { error: res.error || "Unable to onboard school." };
  }

  const origin = await getRequestOriginInfo();
  revalidatePath("/super-admin");

  return {
    success: true,
    message: `${res.data.tenant.name} is live with a 14-day trial!`,
    provisioned: {
      slug: res.data.tenant.slug,
      schoolName: res.data.tenant.name,
      portalUrl: buildTenantPortalEntryUrl({
        slug: res.data.tenant.slug,
        path: "/",
        activeHost: origin.activeHost,
        configuredRootDomain: origin.configuredRootDomain,
        protocol: origin.protocol,
      }),
      loginUrl: buildTenantPortalEntryUrl({
        slug: res.data.tenant.slug,
        path: "/login",
        activeHost: origin.activeHost,
        configuredRootDomain: origin.configuredRootDomain,
        protocol: origin.protocol,
      }),
      principalEmail: res.data.principalEmail,
      planName: res.data.plan.name,
      trialEndsAt: res.data.tenant.subscription_ends_at,
      whatsappPhoneNumber: res.data.whatsappPhoneNumber,
      whatsappProviderMode: res.data.whatsappProviderMode,
      whatsappAutoSend: res.data.whatsappAutoSend,
    },
  };
}

export async function superAdminCreateSchoolAction(
  _prevState: ActionResultState,
  formData: FormData
): Promise<ActionResultState> {
  const actor = await requireSuperAdmin("/super-admin");
  if (!hasServiceRoleEnv()) return missingServiceRoleState();

  const parsed = SuperAdminCreateSchoolSchema.safeParse({
    planId: formData.get("planId"),
    schoolName: formData.get("schoolName"),
    slug: formData.get("slug"),
    city: formData.get("city"),
    province: formData.get("province"),
    address: formData.get("address") || undefined,
    schoolPhone: formData.get("schoolPhone"),
    schoolEmail: formData.get("schoolEmail"),
    shiftsEnabled: getCheckedShifts(formData),
    primaryColor: formData.get("primaryColor") || "#065F46",
    principalName: formData.get("principalName"),
    principalEmail: formData.get("principalEmail"),
    principalPhone: formData.get("principalPhone"),
    principalCnic: formData.get("principalCnic") || undefined,
    principalPassword: formData.get("principalPassword"),
    initialStatus: formData.get("initialStatus") || "active",
    billingCycle: formData.get("billingCycle") || "monthly",
    registrationNo: formData.get("registrationNo") || undefined,
    emisCode: formData.get("emisCode") || undefined,
    referredByBrokerId: formData.get("referredByBrokerId") || undefined,
    referralCodeUsed: formData.get("referralCodeUsed") || undefined,
    sourceLeadId: formData.get("sourceLeadId") || undefined,
    ...parseWhatsAppFormFields(formData),
  });

  if (!parsed.success) {
    return {
      error: "Please check the school and principal fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  const waError = validateWhatsAppCredentialsState(parsed.data);
  if (waError) return waError;

  const res = await provisionSchoolAndPrincipal(parsed.data, {
    mode: "super_admin",
    actorUserId: actor.userId,
  });

  if (res.error || !res.data) {
    return { error: res.error || "Failed to create school." };
  }

  revalidatePath("/super-admin");
  revalidatePath("/broker");
  return {
    success: true,
    message: `Provisioned ${res.data.tenant.name} (${res.data.tenant.slug}) on ${res.data.plan.name}.`,
  };
}

export async function superAdminUpdateSchoolAction(
  _prevState: ActionResultState,
  formData: FormData
): Promise<ActionResultState> {
  const actor = await requireSuperAdmin("/super-admin");
  if (!hasServiceRoleEnv()) return missingServiceRoleState();

  const parsed = UpdateSchoolSchema.safeParse({
    tenantId: formData.get("tenantId"),
    name: formData.get("name"),
    shortName: formData.get("shortName") || undefined,
    city: formData.get("city"),
    province: formData.get("province"),
    address: formData.get("address") || undefined,
    phone: formData.get("phone") || undefined,
    email: formData.get("email") || undefined,
    registrationNo: formData.get("registrationNo") || undefined,
    emisCode: formData.get("emisCode") || undefined,
    primaryColor: formData.get("primaryColor") || "#0f766e",
    shiftsEnabled: getCheckedShifts(formData),
    maxStudentsOverride: formData.get("maxStudentsOverride") ?? "",
  });

  if (!parsed.success) {
    return {
      error: "Invalid school details provided.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  const admin = createSupabaseAdminClient();
  const normalizedPhone = parsed.data.phone
    ? normalizePkPhone(parsed.data.phone) ?? parsed.data.phone
    : null;

  const overrideVal =
    parsed.data.maxStudentsOverride === "" ||
      parsed.data.maxStudentsOverride === undefined
      ? null
      : Number(parsed.data.maxStudentsOverride);

  const { data: updatedTenant, error } = await admin
    .from("tenants")
    .update({
      name: parsed.data.name,
      short_name: parsed.data.shortName || null,
      city: parsed.data.city,
      province: parsed.data.province,
      address: parsed.data.address || null,
      phone: normalizedPhone,
      email: parsed.data.email || null,
      registration_no: parsed.data.registrationNo || null,
      emis_code: parsed.data.emisCode || null,
      primary_color: parsed.data.primaryColor,
      shifts_enabled: parsed.data.shiftsEnabled,
      max_students_override: overrideVal,
    })
    .eq("id", parsed.data.tenantId)
    .select("slug")
    .maybeSingle();

  if (error) {
    return { error: error.message };
  }

  await admin.from("audit_logs").insert({
    tenant_id: parsed.data.tenantId,
    actor_user_id: actor.userId,
    action: "tenant.profile_updated",
    entity_type: "tenant",
    entity_id: parsed.data.tenantId,
    details: { name: parsed.data.name, city: parsed.data.city },
  });

  if (updatedTenant?.slug) {
    updateTag(`tenant-branding-${updatedTenant.slug}`);
  }
  revalidatePath("/super-admin");
  return { success: true, message: `Updated ${parsed.data.name}.` };
}

export async function superAdminManageSubscriptionAction(
  _prevState: ActionResultState,
  formData: FormData
): Promise<ActionResultState> {
  const actor = await requireSuperAdmin("/super-admin");
  if (!hasServiceRoleEnv()) return missingServiceRoleState();

  const parsed = ManageSchoolSubscriptionSchema.safeParse({
    tenantId: formData.get("tenantId"),
    planId: formData.get("planId"),
    status: formData.get("status"),
    billingCycle: formData.get("billingCycle") || "monthly",
    extendMonths: formData.get("extendMonths") ?? 1,
    suspensionReason: formData.get("suspensionReason") || undefined,
    paymentReference: formData.get("paymentReference") || undefined,
  });

  if (!parsed.success) {
    return {
      error: "Invalid subscription update values.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  const admin = createSupabaseAdminClient();
  const [{ data: tenant }, { data: plan }] = await Promise.all([
    admin.from("tenants").select("*").eq("id", parsed.data.tenantId).maybeSingle(),
    admin
      .from("subscription_plans")
      .select("*")
      .eq("id", parsed.data.planId)
      .maybeSingle(),
  ]);

  if (!tenant || !plan) {
    return { error: "School tenant or subscription plan not found." };
  }

  const typedPlan = plan as SubscriptionPlan;
  const now = new Date();
  const currentEnd = new Date(tenant.subscription_ends_at);
  const startBase =
    parsed.data.status === "active" &&
      tenant.status === "active" &&
      currentEnd.getTime() > now.getTime()
      ? currentEnd
      : now;

  const newEndDate =
    parsed.data.extendMonths > 0
      ? computePeriodEndDate(
        startBase,
        parsed.data.status as TenantStatus,
        parsed.data.billingCycle as BillingCycle,
        parsed.data.extendMonths
      )
      : parsed.data.status === "trial" &&
        (tenant.status !== "trial" || currentEnd.getTime() <= now.getTime())
        ? computePeriodEndDate(
          now,
          "trial",
          parsed.data.billingCycle as BillingCycle,
          1
        )
        : currentEnd;

  const periodStart =
    newEndDate.getTime() > now.getTime()
      ? now
      : new Date(
        Math.min(
          new Date(tenant.subscription_starts_at).getTime(),
          newEndDate.getTime() - 1000
        )
      );

  const cycleMonths =
    parsed.data.extendMonths > 0
      ? parsed.data.extendMonths
      : parsed.data.billingCycle === "annual"
        ? 12
        : parsed.data.billingCycle === "quarterly"
          ? 3
          : 1;

  const { error: updateErr } = await admin
    .from("tenants")
    .update({
      subscription_plan_id: typedPlan.id,
      status: parsed.data.status,
      subscription_ends_at: newEndDate.toISOString(),
      trial_ends_at:
        parsed.data.status === "trial" ? newEndDate.toISOString() : null,
      suspension_reason:
        parsed.data.status === "suspended"
          ? parsed.data.suspensionReason || "Suspended by platform Super Admin."
          : null,
    })
    .eq("id", tenant.id);

  if (updateErr) {
    return { error: updateErr.message };
  }

  await admin.from("tenant_subscriptions").insert({
    tenant_id: tenant.id,
    plan_id: typedPlan.id,
    status: parsed.data.status,
    billing_cycle: parsed.data.billingCycle,
    price_pkr:
      parsed.data.status === "active"
        ? Number(typedPlan.monthly_price_pkr) * cycleMonths
        : 0,
    period_start: periodStart.toISOString(),
    period_end: newEndDate.toISOString(),
    paid_at: parsed.data.status === "active" ? now.toISOString() : null,
    payment_reference: parsed.data.paymentReference || null,
    notes:
      parsed.data.status === "suspended"
        ? parsed.data.suspensionReason || "Account suspended"
        : `Plan updated to ${typedPlan.name} (${parsed.data.status})`,
    created_by: actor.userId,
  });

  await admin.from("audit_logs").insert({
    tenant_id: tenant.id,
    actor_user_id: actor.userId,
    action: "tenant.subscription_updated",
    entity_type: "tenant",
    entity_id: tenant.id,
    details: {
      plan_code: typedPlan.code,
      status: parsed.data.status,
      ends_at: newEndDate.toISOString(),
    },
  });

  updateTag(`tenant-branding-${tenant.slug}`);
  revalidatePath("/super-admin");
  revalidatePath(`/tenant/${tenant.slug}`, "layout");
  return {
    success: true,
    message: `${tenant.name} updated to ${typedPlan.name} (${parsed.data.status}).`,
  };
}

export async function superAdminAllocateCreditsAction(
  _prevState: ActionResultState,
  formData: FormData
): Promise<ActionResultState> {
  const actor = await requireSuperAdmin("/super-admin");
  if (!hasServiceRoleEnv()) return missingServiceRoleState();

  const parsed = AllocateCreditsSchema.safeParse({
    tenantId: formData.get("tenantId"),
    channel: formData.get("channel"),
    creditsDelta: formData.get("creditsDelta"),
    reason: formData.get("reason"),
  });

  if (!parsed.success) {
    return {
      error: "Please enter a valid non-zero credit amount and reason.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.rpc("allocate_tenant_credits", {
    p_tenant_id: parsed.data.tenantId,
    p_channel: parsed.data.channel,
    p_credits_delta: parsed.data.creditsDelta,
    p_reason: parsed.data.reason,
    p_actor_id: actor.userId,
  });

  if (error) {
    return { error: error.message };
  }

  const row = Array.isArray(data) ? data[0] : data;
  revalidatePath("/super-admin");
  return {
    success: true,
    message: `${parsed.data.channel.toUpperCase()} credits updated. New balance: ${row?.balance_after ?? "updated"
      }.`,
  };
}

export async function superAdminUpsertPlanAction(
  _prevState: ActionResultState,
  formData: FormData
): Promise<ActionResultState> {
  const actor = await requireSuperAdmin("/super-admin");
  if (!hasServiceRoleEnv()) return missingServiceRoleState();

  const parsed = SubscriptionPlanSchema.safeParse({
    planId: formData.get("planId") || undefined,
    code: formData.get("code"),
    name: formData.get("name"),
    description: formData.get("description") || undefined,
    monthlyPricePkr: formData.get("monthlyPricePkr"),
    maxStudents: formData.get("maxStudents"),
    maxStaff: formData.get("maxStaff"),
    monthlySmsQuota: formData.get("monthlySmsQuota"),
    monthlyWhatsappQuota: formData.get("monthlyWhatsappQuota"),
    sortOrder: formData.get("sortOrder") || 10,
    isActive: formData.get("isActive") === "on",
    jazzcashEasypaisa: formData.get("jazzcashEasypaisa") === "on",
    eveningShift: formData.get("eveningShift") === "on",
    qrCertificates: formData.get("qrCertificates") === "on",
  });

  if (!parsed.success) {
    return {
      error: "Please review the plan fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  const admin = createSupabaseAdminClient();
  const payload = {
    code: parsed.data.code,
    name: parsed.data.name,
    description: parsed.data.description || null,
    monthly_price_pkr: parsed.data.monthlyPricePkr,
    max_students: parsed.data.maxStudents,
    max_staff: parsed.data.maxStaff,
    monthly_sms_quota: parsed.data.monthlySmsQuota,
    monthly_whatsapp_quota: parsed.data.monthlyWhatsappQuota,
    sort_order: parsed.data.sortOrder,
    is_active: parsed.data.isActive,
    features: {
      counter_cash_pos: true,
      qr_certificates: parsed.data.qrCertificates,
      jazzcash_easypaisa: parsed.data.jazzcashEasypaisa,
      evening_shift: parsed.data.eveningShift,
    },
  };

  if (parsed.data.planId) {
    const { error } = await admin
      .from("subscription_plans")
      .update(payload)
      .eq("id", parsed.data.planId);
    if (error) {
      return {
        error:
          error.code === "23505"
            ? `A subscription plan with code "${parsed.data.code}" already exists.`
            : error.message,
      };
    }
  } else {
    const { error } = await admin.from("subscription_plans").insert(payload);
    if (error) {
      return {
        error:
          error.code === "23505"
            ? `A subscription plan with code "${parsed.data.code}" already exists.`
            : error.message,
      };
    }
  }

  await admin.from("audit_logs").insert({
    tenant_id: null,
    actor_user_id: actor.userId,
    action: parsed.data.planId ? "plan.updated" : "plan.created",
    entity_type: "subscription_plan",
    entity_id: parsed.data.planId ?? null,
    details: { code: parsed.data.code, monthly_price_pkr: parsed.data.monthlyPricePkr },
  });

  updateTag("subscription-plans");
  revalidatePath("/super-admin");
  revalidatePath("/");
  revalidatePath("/onboarding");

  return {
    success: true,
    message: `Saved plan "${parsed.data.name}" (${parsed.data.code}).`,
  };
}

