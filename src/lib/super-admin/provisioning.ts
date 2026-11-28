import "server-only";
import { encryptSecret, maskSecretTail } from "@/lib/comms/crypto";
import { hasServiceRoleEnv } from "@/lib/env";
import { normalizePkPhone } from "@/lib/pk-format";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import {
  computePeriodEndDate,
  type SuperAdminCreateSchoolSchema,
} from "@/lib/super-admin/schemas";
import type {
  ShiftType,
  SubscriptionPlan,
  Tenant,
  WhatsAppProviderMode,
} from "@/types/database";
import type * as z from "zod";

export const DEFAULT_PAKISTANI_CLASSES = [
  { name: "Playgroup", level_order: 1, default_monthly_fee_pkr: 2500 },
  { name: "Nursery", level_order: 2, default_monthly_fee_pkr: 2800 },
  { name: "Prep", level_order: 3, default_monthly_fee_pkr: 3000 },
  { name: "Class 1", level_order: 4, default_monthly_fee_pkr: 3200 },
  { name: "Class 2", level_order: 5, default_monthly_fee_pkr: 3400 },
  { name: "Class 3", level_order: 6, default_monthly_fee_pkr: 3600 },
  { name: "Class 4", level_order: 7, default_monthly_fee_pkr: 3800 },
  { name: "Class 5", level_order: 8, default_monthly_fee_pkr: 4000 },
  { name: "Class 6", level_order: 9, default_monthly_fee_pkr: 4400 },
  { name: "Class 7", level_order: 10, default_monthly_fee_pkr: 4600 },
  { name: "Class 8", level_order: 11, default_monthly_fee_pkr: 4800 },
  { name: "Class 9", level_order: 12, default_monthly_fee_pkr: 5200 },
  { name: "Class 10", level_order: 13, default_monthly_fee_pkr: 5500 },
] as const;

export const DEFAULT_FEE_HEADS = [
  { name: "Monthly Tuition", frequency: "monthly" as const, is_refundable: false },
  { name: "Admission Fee", frequency: "one_time" as const, is_refundable: false },
  { name: "Annual Fund", frequency: "annual" as const, is_refundable: false },
  { name: "Exam Fee", frequency: "exam" as const, is_refundable: false },
  { name: "Lab & Computer", frequency: "monthly" as const, is_refundable: false },
  { name: "Tour / Misc", frequency: "one_time" as const, is_refundable: false },
] as const;

export const DEFAULT_BISE_GRADING_RULES = [
  { grade: "A+", min_percent: 90, max_percent: 100, gpa: 4.0, remarks: "Exceptional" },
  { grade: "A", min_percent: 80, max_percent: 89.99, gpa: 3.7, remarks: "Excellent" },
  { grade: "B", min_percent: 70, max_percent: 79.99, gpa: 3.2, remarks: "Very Good" },
  { grade: "C", min_percent: 60, max_percent: 69.99, gpa: 2.7, remarks: "Good" },
  { grade: "D", min_percent: 50, max_percent: 59.99, gpa: 2.0, remarks: "Satisfactory" },
  { grade: "E", min_percent: 40, max_percent: 49.99, gpa: 1.5, remarks: "Pass" },
  { grade: "F", min_percent: 0, max_percent: 39.99, gpa: 0.0, remarks: "Needs Improvement" },
] as const;

export const DEFAULT_NOTIFICATION_TEMPLATES = [
  {
    event_type: "student_absent" as const,
    name: "Daily Absence Alert",
    body_template:
      "Dear Parent, {student_name} was marked Absent today. Please contact the school office if uninformed.",
  },
  {
    event_type: "fee_challan_generated" as const,
    name: "Monthly Challan Issued",
    body_template:
      "Fee Challan for {student_name} amounting to PKR {amount} has been generated. Due date: {due_date}.",
  },
  {
    event_type: "fee_paid_receipt" as const,
    name: "Fee Payment Receipt",
    body_template:
      "Thank you! Fee payment of PKR {amount} for {student_name} has been received and verified.",
  },
  {
    event_type: "fee_defaulter_reminder" as const,
    name: "Overdue Fee Reminder",
    body_template:
      "Reminder: Fee of PKR {amount} for {student_name} was due on {due_date}. Please settle to avoid late surcharge.",
  },
  {
    event_type: "exam_results_published" as const,
    name: "Exam Results Published",
    body_template:
      "Exam results for {student_name} are published ({marks}). Log into the Parent Portal to download the result card.",
  },
  {
    event_type: "student_birthday" as const,
    name: "Student Birthday Wish",
    body_template:
      "Warm birthday wishes to {student_name} from your school campus family!",
  },
  {
    event_type: "bulk_announcement" as const,
    name: "Campus Announcement",
    body_template: "Notice for parents of {student_name}: {marks}",
  },
] as const;

type ProvisionInput = z.infer<typeof SuperAdminCreateSchoolSchema>;

export interface ProvisionedSchoolResult {
  tenant: Tenant;
  plan: SubscriptionPlan;
  principalEmail: string;
  whatsappPhoneNumber: string;
  whatsappProviderMode: WhatsAppProviderMode;
  whatsappAutoSend: boolean;
}

export async function seedTenantStarterDefaults(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  tenantId: string,
  shiftsEnabled: ShiftType[]
) {
  await admin.from("academic_years").insert({
    tenant_id: tenantId,
    name: "2026-2027",
    start_date: "2026-04-01",
    end_date: "2027-03-31",
    is_current: true,
  });

  const { data: insertedClasses } = await admin
    .from("classes")
    .insert(
      DEFAULT_PAKISTANI_CLASSES.map((c) => ({
        tenant_id: tenantId,
        ...c,
      }))
    )
    .select("id");

  if (insertedClasses && insertedClasses.length > 0) {
    const sections = insertedClasses.flatMap((cls) =>
      shiftsEnabled.map((shift) => ({
        tenant_id: tenantId,
        class_id: cls.id,
        name: "A",
        shift,
        capacity: 40,
      }))
    );
    await admin.from("sections").insert(sections);
  }

  await admin.from("fee_heads").insert(
    DEFAULT_FEE_HEADS.map((fh) => ({
      tenant_id: tenantId,
      ...fh,
    }))
  );

  await admin.from("grading_scales").insert({
    tenant_id: tenantId,
    name: "Standard BISE Scale",
    is_default: true,
    rules: DEFAULT_BISE_GRADING_RULES,
  });

  const templates = DEFAULT_NOTIFICATION_TEMPLATES.flatMap((tpl) => [
    {
      tenant_id: tenantId,
      event_type: tpl.event_type,
      channel: "sms" as const,
      name: `${tpl.name} (SMS)`,
      body_template: tpl.body_template,
      is_active: true,
    },
    {
      tenant_id: tenantId,
      event_type: tpl.event_type,
      channel: "whatsapp" as const,
      name: `${tpl.name} (WhatsApp)`,
      body_template: tpl.body_template,
      is_active: true,
    },
  ]);

  await admin.from("notification_templates").insert(templates);
}

export async function provisionSchoolAndPrincipal(
  input: ProvisionInput,
  options: { mode: "public_onboarding" | "super_admin"; actorUserId?: string }
): Promise<{ data?: ProvisionedSchoolResult; error?: string }> {
  if (!hasServiceRoleEnv()) {
    return {
      error:
        "SUPABASE_SERVICE_ROLE_KEY is not configured in .env.local yet. Add the project's Secret/Service Role key from Supabase Dashboard → Project Settings → API Keys to enable live school provisioning.",
    };
  }

  const admin = createSupabaseAdminClient();
  const normalizedSlug = input.slug.trim().toLowerCase();

  // 1. Check slug availability
  const { data: existingTenant } = await admin
    .from("tenants")
    .select("id")
    .eq("slug", normalizedSlug)
    .maybeSingle();

  if (existingTenant) {
    return {
      error: `Subdomain "${normalizedSlug}" is already registered. Choose a different school slug.`,
    };
  }

  // 2. Resolve subscription plan by UUID or fallback/code
  const isUuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      input.planId
    );
  const planQuery = admin.from("subscription_plans").select("*");
  const { data: planRow, error: planErr } = isUuid
    ? await planQuery.eq("id", input.planId).maybeSingle()
    : await planQuery
        .eq("code", input.planId.replace(/^fallback-/, ""))
        .maybeSingle();

  if (planErr || !planRow) {
    return { error: "Selected subscription plan could not be found." };
  }

  const plan = planRow as SubscriptionPlan;
  if (options.mode === "public_onboarding" && !plan.is_active) {
    return { error: "Selected subscription plan is currently unavailable." };
  }

  // 3. Create Supabase Auth user for Principal (school_admin)
  const principalPhone =
    normalizePkPhone(input.principalPhone) ?? input.principalPhone;
  const schoolPhone = normalizePkPhone(input.schoolPhone) ?? input.schoolPhone;

  const { data: authData, error: authErr } = await admin.auth.admin.createUser({
    email: input.principalEmail,
    password: input.principalPassword,
    email_confirm: true,
    user_metadata: {
      full_name: input.principalName,
      phone: principalPhone,
    },
  });

  if (authErr || !authData.user) {
    return {
      error:
        authErr?.message ||
        "Could not create Principal user account (email may already be registered).",
    };
  }

  const userId = authData.user.id;
  const now = new Date();
  const status = options.mode === "public_onboarding" ? "trial" : input.initialStatus;
  const periodEnd = computePeriodEndDate(now, status, input.billingCycle);

  const initialSmsCredits =
    status === "trial"
      ? Math.min(250, plan.monthly_sms_quota)
      : plan.monthly_sms_quota;
  const initialWhatsappCredits =
    status === "trial"
      ? Math.min(100, plan.monthly_whatsapp_quota)
      : plan.monthly_whatsapp_quota;

  // Optional partner broker attribution
  let resolvedBrokerId: string | null = null;
  let resolvedReferralCode: string | null = input.referralCodeUsed?.trim().toUpperCase() || null;
  if (input.referredByBrokerId) {
    const { data: brokerRow } = await admin
      .from("brokers")
      .select("id, referral_code")
      .eq("id", input.referredByBrokerId)
      .maybeSingle();
    if (brokerRow) {
      resolvedBrokerId = brokerRow.id as string;
      resolvedReferralCode =
        resolvedReferralCode ?? ((brokerRow.referral_code as string | null) ?? null);
    }
  } else if (resolvedReferralCode) {
    const { data: brokerByCode } = await admin
      .from("brokers")
      .select("id, referral_code")
      .eq("referral_code", resolvedReferralCode)
      .maybeSingle();
    if (brokerByCode) {
      resolvedBrokerId = brokerByCode.id as string;
      resolvedReferralCode = brokerByCode.referral_code as string;
    }
  }

  // 4. Insert tenant (roll back auth user if tenant creation fails)
  const tenantInsertPayload: Record<string, unknown> = {
    slug: normalizedSlug,
    name: input.schoolName,
    city: input.city,
    province: input.province,
    address: input.address || null,
    phone: schoolPhone,
    email: input.schoolEmail,
    registration_no: input.registrationNo || null,
    emis_code: input.emisCode || null,
    primary_color: input.primaryColor,
    shifts_enabled: input.shiftsEnabled,
    status,
    subscription_plan_id: plan.id,
    subscription_starts_at: now.toISOString(),
    subscription_ends_at: periodEnd.toISOString(),
    trial_ends_at: status === "trial" ? periodEnd.toISOString() : null,
    sms_credits_balance: initialSmsCredits,
    whatsapp_credits_balance: initialWhatsappCredits,
    onboarded_by: options.actorUserId ?? userId,
  };
  if (resolvedBrokerId) {
    tenantInsertPayload.referred_by_broker_id = resolvedBrokerId;
    tenantInsertPayload.referral_code_used = resolvedReferralCode;
  }

  const { data: tenantRow, error: tenantErr } = await admin
    .from("tenants")
    .insert(tenantInsertPayload)
    .select("*")
    .single();

  if (tenantErr || !tenantRow) {
    await admin.auth.admin.deleteUser(userId);
    return {
      error: tenantErr?.message || "Failed to provision school tenant record.",
    };
  }

  const tenant = tenantRow as Tenant;

  // 5. Profile, membership, billing ledger, credits, starter defaults, audit log
  await admin
    .from("profiles")
    .update({
      full_name: input.principalName,
      phone: principalPhone,
      cnic: input.principalCnic || null,
      role: "school_admin",
      default_tenant_id: tenant.id,
    })
    .eq("id", userId);

  const { error: memberErr } = await admin.from("tenant_memberships").insert({
    tenant_id: tenant.id,
    user_id: userId,
    role: "school_admin",
    is_active: true,
    designation: "Principal / Campus Admin",
    invited_by: options.actorUserId ?? userId,
  });

  if (memberErr) {
    await admin.from("tenants").delete().eq("id", tenant.id);
    await admin.auth.admin.deleteUser(userId);
    return {
      error: memberErr.message || "Failed to assign Principal role to campus.",
    };
  }

  await admin.from("tenant_subscriptions").insert({
    tenant_id: tenant.id,
    plan_id: plan.id,
    status,
    billing_cycle: input.billingCycle,
    price_pkr: status === "trial" ? 0 : plan.monthly_price_pkr,
    period_start: now.toISOString(),
    period_end: periodEnd.toISOString(),
    paid_at: status === "active" ? now.toISOString() : null,
    notes:
      options.mode === "public_onboarding"
        ? "Self-serve 14-day trial onboarding"
        : "Provisioned via Super Admin Panel",
    created_by: options.actorUserId ?? userId,
  });

  const creditRows: Array<{
    tenant_id: string;
    channel: "sms" | "whatsapp";
    credits_delta: number;
    balance_after: number;
    reason: string;
    allocated_by: string;
  }> = [];

  if (initialSmsCredits > 0) {
    creditRows.push({
      tenant_id: tenant.id,
      channel: "sms",
      credits_delta: initialSmsCredits,
      balance_after: initialSmsCredits,
      reason: status === "trial" ? "Trial welcome SMS quota" : `${plan.name} initial SMS quota`,
      allocated_by: options.actorUserId ?? userId,
    });
  }
  if (initialWhatsappCredits > 0) {
    creditRows.push({
      tenant_id: tenant.id,
      channel: "whatsapp",
      credits_delta: initialWhatsappCredits,
      balance_after: initialWhatsappCredits,
      reason:
        status === "trial"
          ? "Trial welcome WhatsApp quota"
          : `${plan.name} initial WhatsApp quota`,
      allocated_by: options.actorUserId ?? userId,
    });
  }
  if (creditRows.length > 0) {
    await admin.from("credit_allocations").insert(creditRows);
  }

  await seedTenantStarterDefaults(admin, tenant.id, input.shiftsEnabled);

  const waPhone =
    (input.whatsappPhoneNumber
      ? normalizePkPhone(input.whatsappPhoneNumber) ?? input.whatsappPhoneNumber
      : schoolPhone) || schoolPhone;
  const waMode: WhatsAppProviderMode =
    input.whatsappProviderMode ?? "platform_managed";
  const waAutoSend = input.whatsappAutoSend ?? true;
  const cleanToken = input.whatsappAccessToken?.trim();

  await admin.from("tenant_whatsapp_configs").upsert(
    {
      tenant_id: tenant.id,
      provider_mode: waMode,
      whatsapp_phone_number: waPhone,
      meta_phone_number_id: input.whatsappMetaPhoneNumberId?.trim() || null,
      meta_waba_id: input.whatsappMetaWabaId?.trim() || null,
      custom_gateway_url: input.whatsappCustomGatewayUrl?.trim() || null,
      encrypted_access_token: cleanToken ? encryptSecret(cleanToken) : null,
      token_last4: cleanToken ? maskSecretTail(cleanToken) : null,
      auto_send_enabled: waAutoSend,
      auto_on_absent: true,
      auto_on_challan: true,
      auto_on_receipt: true,
      auto_on_exam_publish: true,
      auto_on_birthday: true,
      updated_by: options.actorUserId ?? userId,
    },
    { onConflict: "tenant_id" }
  );

  if (input.sourceLeadId) {
    await admin
      .from("broker_leads")
      .update({
        status: "registered",
        converted_tenant_id: tenant.id,
        reviewed_by: options.actorUserId ?? userId,
        reviewed_at: now.toISOString(),
      })
      .eq("id", input.sourceLeadId);
  }

  await admin.from("audit_logs").insert({
    tenant_id: tenant.id,
    actor_user_id: options.actorUserId ?? userId,
    action: "tenant.onboarded",
    entity_type: "tenant",
    entity_id: tenant.id,
    details: {
      slug: tenant.slug,
      plan_code: plan.code,
      status,
      mode: options.mode,
      referred_by_broker_id: resolvedBrokerId,
      source_lead_id: input.sourceLeadId ?? null,
      whatsapp_mode: waMode,
      whatsapp_auto_send: waAutoSend,
    },
  });

  return {
    data: {
      tenant,
      plan,
      principalEmail: input.principalEmail,
      whatsappPhoneNumber: waPhone,
      whatsappProviderMode: waMode,
      whatsappAutoSend: waAutoSend,
    },
  };
}

