"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { requireBrokerSession, requireSuperAdmin } from "@/lib/auth/dal";
import {
  CreateBrokerSchema,
  RejectBrokerLeadSchema,
  SubmitBrokerLeadSchema,
  UpdateBrokerSchema,
} from "@/lib/brokers/schemas";
import { hasServiceRoleEnv } from "@/lib/env";
import { normalizePkPhone } from "@/lib/pk-format";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "@/lib/supabase/server";

export interface BrokerActionState {
  success?: boolean;
  message?: string;
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
}

export async function submitBrokerLeadAction(
  _prevState: BrokerActionState,
  formData: FormData
): Promise<BrokerActionState> {
  const ctx = await requireBrokerSession();
  if (ctx.isSuperAdminPreview) {
    return {
      error:
        "Preview mode is read-only. Sign in with a Broker account to submit leads, or use Create School directly in Super Admin.",
    };
  }

  if (!ctx.broker || ctx.broker.status !== "active") {
    return { error: "Only active Partner Brokers can submit school requests." };
  }

  const parsed = SubmitBrokerLeadSchema.safeParse({
    schoolName: formData.get("schoolName"),
    city: formData.get("city"),
    principalName: formData.get("principalName"),
    principalPhone: formData.get("principalPhone"),
    approxStudents: formData.get("approxStudents") ?? "",
    notes: formData.get("notes") || undefined,
  });

  if (!parsed.success) {
    return {
      error: "Please fix the highlighted fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  const principalPhone =
    normalizePkPhone(parsed.data.principalPhone) ?? parsed.data.principalPhone;
  const approxStudents =
    parsed.data.approxStudents === "" ||
    parsed.data.approxStudents === undefined
      ? null
      : Number(parsed.data.approxStudents);

  // Use RLS-enforced authenticated client — Postgres enforces broker_id = current_broker_id()
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("broker_leads").insert({
    broker_id: ctx.broker.id,
    school_name: parsed.data.schoolName,
    city: parsed.data.city,
    principal_name: parsed.data.principalName,
    principal_phone: principalPhone,
    approx_students: approxStudents,
    notes: parsed.data.notes || null,
    status: "pending_review",
  });

  if (error) {
    return { error: error.message };
  }

  revalidatePath("/broker");
  revalidatePath("/super-admin");

  return {
    success: true,
    message: `Onboarding request for "${parsed.data.schoolName}" submitted to Platform Super Admin.`,
  };
}

export async function superAdminCreateBrokerAction(
  _prevState: BrokerActionState,
  formData: FormData
): Promise<BrokerActionState> {
  const actor = await requireSuperAdmin("/super-admin");
  if (!hasServiceRoleEnv()) {
    return {
      error:
        "SUPABASE_SERVICE_ROLE_KEY is required in .env.local to provision broker accounts.",
    };
  }

  const parsed = CreateBrokerSchema.safeParse({
    fullName: formData.get("fullName"),
    email: formData.get("email"),
    password: formData.get("password"),
    phone: formData.get("phone"),
    cnic: formData.get("cnic") || undefined,
    city: formData.get("city"),
    referralCode: formData.get("referralCode"),
    commissionPercent: formData.get("commissionPercent") ?? 10,
  });

  if (!parsed.success) {
    return {
      error: "Please review the broker details.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  const admin = createSupabaseAdminClient();
  const normalizedPhone =
    normalizePkPhone(parsed.data.phone) ?? parsed.data.phone;

  const { data: existingRef } = await admin
    .from("brokers")
    .select("id")
    .eq("referral_code", parsed.data.referralCode)
    .maybeSingle();

  if (existingRef) {
    return {
      error: `Referral code "${parsed.data.referralCode}" is already assigned to another broker.`,
    };
  }

  const { data: authData, error: authErr } = await admin.auth.admin.createUser({
    email: parsed.data.email,
    password: parsed.data.password,
    email_confirm: true,
    user_metadata: {
      full_name: parsed.data.fullName,
      phone: normalizedPhone,
    },
    app_metadata: {
      role: "broker",
    },
  });

  if (authErr || !authData.user) {
    return {
      error:
        authErr?.message ||
        "Could not create broker auth user (email may already be registered).",
    };
  }

  const userId = authData.user.id;
  const { error: profileErr } = await admin.from("profiles").upsert(
    {
      id: userId,
      email: parsed.data.email,
      full_name: parsed.data.fullName,
      phone: normalizedPhone,
      cnic: parsed.data.cnic || null,
      is_super_admin: false,
      role: "broker",
      default_tenant_id: null,
    },
    { onConflict: "id" }
  );

  if (profileErr) {
    await admin.auth.admin.deleteUser(userId);
    return { error: profileErr.message };
  }

  const { error: insertErr } = await admin.from("brokers").insert({
    user_id: userId,
    full_name: parsed.data.fullName,
    email: parsed.data.email,
    phone: normalizedPhone,
    cnic: parsed.data.cnic || null,
    city: parsed.data.city,
    referral_code: parsed.data.referralCode,
    commission_percent: parsed.data.commissionPercent,
    status: "active",
    created_by: actor.userId,
  });

  if (insertErr) {
    await admin.auth.admin.deleteUser(userId);
    return { error: insertErr.message };
  }

  await admin.from("audit_logs").insert({
    tenant_id: null,
    actor_user_id: actor.userId,
    action: "broker.created",
    entity_type: "broker",
    details: {
      email: parsed.data.email,
      referral_code: parsed.data.referralCode,
      commission_percent: parsed.data.commissionPercent,
    },
  });

  revalidatePath("/super-admin");
  return {
    success: true,
    message: `Partner Broker "${parsed.data.fullName}" provisioned with code ${parsed.data.referralCode}.`,
  };
}

export async function superAdminUpdateBrokerAction(
  _prevState: BrokerActionState,
  formData: FormData
): Promise<BrokerActionState> {
  const actor = await requireSuperAdmin("/super-admin");
  if (!hasServiceRoleEnv()) {
    return {
      error: "SUPABASE_SERVICE_ROLE_KEY is required to update broker accounts.",
    };
  }

  const parsed = UpdateBrokerSchema.safeParse({
    brokerId: formData.get("brokerId"),
    fullName: formData.get("fullName"),
    phone: formData.get("phone"),
    cnic: formData.get("cnic") || undefined,
    city: formData.get("city"),
    referralCode: formData.get("referralCode"),
    commissionPercent: formData.get("commissionPercent") ?? 10,
    status: formData.get("status") || "active",
  });

  if (!parsed.success) {
    return {
      error: "Please fix the highlighted broker fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  const admin = createSupabaseAdminClient();
  const normalizedPhone =
    normalizePkPhone(parsed.data.phone) ?? parsed.data.phone;

  const { data: updated, error } = await admin
    .from("brokers")
    .update({
      full_name: parsed.data.fullName,
      phone: normalizedPhone,
      cnic: parsed.data.cnic || null,
      city: parsed.data.city,
      referral_code: parsed.data.referralCode,
      commission_percent: parsed.data.commissionPercent,
      status: parsed.data.status,
    })
    .eq("id", parsed.data.brokerId)
    .select("user_id")
    .maybeSingle();

  if (error) {
    return { error: error.message };
  }

  if (updated?.user_id) {
    await admin
      .from("profiles")
      .update({
        full_name: parsed.data.fullName,
        phone: normalizedPhone,
        cnic: parsed.data.cnic || null,
      })
      .eq("id", updated.user_id);
  }

  await admin.from("audit_logs").insert({
    tenant_id: null,
    actor_user_id: actor.userId,
    action: "broker.updated",
    entity_type: "broker",
    entity_id: parsed.data.brokerId,
    details: {
      referral_code: parsed.data.referralCode,
      commission_percent: parsed.data.commissionPercent,
      status: parsed.data.status,
    },
  });

  revalidatePath("/super-admin");
  revalidatePath("/broker");
  return {
    success: true,
    message: `Updated broker ${parsed.data.fullName} (${parsed.data.status}).`,
  };
}

export async function superAdminRejectBrokerLeadAction(
  formData: FormData
): Promise<BrokerActionState> {
  const actor = await requireSuperAdmin("/super-admin");
  if (!hasServiceRoleEnv()) {
    return { error: "SUPABASE_SERVICE_ROLE_KEY is missing." };
  }

  const parsed = RejectBrokerLeadSchema.safeParse({
    leadId: formData.get("leadId"),
    rejectionReason: formData.get("rejectionReason") || undefined,
  });

  if (!parsed.success) {
    return { error: "Invalid lead request." };
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("broker_leads")
    .update({
      status: "rejected",
      reviewed_by: actor.userId,
      reviewed_at: new Date().toISOString(),
      rejection_reason: parsed.data.rejectionReason || "Declined by Super Admin",
    })
    .eq("id", parsed.data.leadId)
    .eq("status", "pending_review");

  if (error) {
    return { error: error.message };
  }

  await admin.from("audit_logs").insert({
    tenant_id: null,
    actor_user_id: actor.userId,
    action: "broker_lead.rejected",
    entity_type: "broker_lead",
    entity_id: parsed.data.leadId,
    details: { reason: parsed.data.rejectionReason || null },
  });

  revalidatePath("/super-admin");
  revalidatePath("/broker");
  return { success: true, message: "Onboarding request marked as rejected." };
}

