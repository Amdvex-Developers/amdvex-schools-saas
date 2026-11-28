"use server";

import { revalidatePath, updateTag } from "next/cache";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import * as z from "zod";
import { requireTenantSession } from "@/lib/auth/dal";
import { getR2Env, hasR2Env, hasServiceRoleEnv } from "@/lib/env";
import { normalizePkPhone } from "@/lib/pk-format";
import {
  AcademicYearSchema,
  AssignClassSubjectSchema,
  canAddStaffWithinPlan,
  canManageStaffTarget,
  CreateStaffMemberSchema,
  DEFAULT_PAKISTANI_SUBJECTS,
  SchoolClassSchema,
  SchoolSectionSchema,
  SubjectSchema,
  UpdateCampusProfileSchema,
  UpdateStaffMembershipSchema,
} from "@/lib/school-admin/schemas";
import { buildTenantAssetKey, getR2Client } from "@/lib/storage/r2";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "@/lib/supabase/server";
import type { SchoolRole } from "@/types/database";

export interface SchoolActionState {
  success?: boolean;
  message?: string;
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
}

const ALLOWED_LOGO_TYPES = new Map<string, string>([
  ["image/png", "png"],
  ["image/jpeg", "jpg"],
  ["image/webp", "webp"],
]);

const MAX_LOGO_BYTES = 2 * 1024 * 1024;

function revalidateSchoolAdminPaths(slug: string) {
  updateTag(`tenant-branding-${slug}`);
  const base = `/tenant/${slug}`;
  revalidatePath(`${base}`, "layout");
  revalidatePath(`${base}/admin`);
  revalidatePath(`${base}/admin/settings`);
  revalidatePath(`${base}/admin/staff`);
  revalidatePath(`${base}/admin/academics`);
}

function getCheckedShifts(formData: FormData): string[] {
  return formData
    .getAll("shiftsEnabled")
    .map((v) => String(v))
    .filter((v) => v === "morning" || v === "evening");
}

function failValidation(error: z.ZodError): SchoolActionState {
  return {
    error: "Please fix the highlighted fields.",
    fieldErrors: z.flattenError(error).fieldErrors,
  };
}

function isUniqueViolation(error: { code?: string | null; message?: string }) {
  return (
    error.code === "23505" ||
    Boolean(error.message?.toLowerCase().includes("duplicate key value"))
  );
}

export async function updateCampusProfileAction(
  slug: string,
  _prev: SchoolActionState,
  formData: FormData
): Promise<SchoolActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/settings",
  });

  const parsed = UpdateCampusProfileSchema.safeParse({
    name: formData.get("name"),
    shortName: String(formData.get("shortName") ?? "").trim() || undefined,
    registrationNo:
      String(formData.get("registrationNo") ?? "").trim() || undefined,
    emisCode: String(formData.get("emisCode") ?? "").trim() || undefined,
    city: formData.get("city"),
    province: formData.get("province"),
    address: String(formData.get("address") ?? "").trim() || undefined,
    phone: String(formData.get("phone") ?? "").trim() || undefined,
    email: String(formData.get("email") ?? "").trim() || undefined,
    primaryColor: formData.get("primaryColor") || ctx.tenant.primary_color,
    shiftsEnabled: getCheckedShifts(formData),
    logoUrl: String(formData.get("logoUrl") ?? "").trim() || undefined,
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  let resolvedLogoUrl: string | null = parsed.data.logoUrl || null;
  const logoFile = formData.get("logoFile");
  if (logoFile instanceof File && logoFile.size > 0) {
    if (!hasR2Env()) {
      return {
        error:
          "Cloudflare R2 storage is not configured in .env.local yet. Paste an external Logo URL instead or configure R2 keys.",
      };
    }
    const ext = ALLOWED_LOGO_TYPES.get(logoFile.type);
    if (!ext) {
      return {
        error: "School logo must be a PNG, JPG, or WEBP image.",
      };
    }
    if (logoFile.size > MAX_LOGO_BYTES) {
      return {
        error: "School logo image cannot exceed 2 MB.",
      };
    }

    try {
      const { bucketName, publicBaseUrl } = getR2Env();
      const key = buildTenantAssetKey(
        ctx.tenant.id,
        "school-logos",
        `logo-${Date.now()}.${ext}`
      );
      const buffer = Buffer.from(await logoFile.arrayBuffer());
      await getR2Client().send(
        new PutObjectCommand({
          Bucket: bucketName,
          Key: key,
          Body: buffer,
          ContentType: logoFile.type,
        })
      );
      resolvedLogoUrl = publicBaseUrl
        ? `${publicBaseUrl.replace(/\/$/, "")}/${key}`
        : key;
    } catch (uploadErr) {
      return {
        error:
          uploadErr instanceof Error
            ? `Logo upload failed: ${uploadErr.message}`
            : "Failed to upload school logo to R2.",
      };
    }
  }

  const normalizedPhone = parsed.data.phone
    ? (normalizePkPhone(parsed.data.phone) ?? parsed.data.phone)
    : null;

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("tenants")
    .update({
      name: parsed.data.name,
      short_name: parsed.data.shortName || null,
      registration_no: parsed.data.registrationNo || null,
      emis_code: parsed.data.emisCode || null,
      city: parsed.data.city,
      province: parsed.data.province,
      address: parsed.data.address || null,
      phone: normalizedPhone,
      email: parsed.data.email || null,
      primary_color: parsed.data.primaryColor,
      shifts_enabled: parsed.data.shiftsEnabled,
      logo_url: resolvedLogoUrl || null,
    })
    .eq("id", ctx.tenant.id);

  if (error) {
    return { error: error.message };
  }

  await supabase.from("audit_logs").insert({
    tenant_id: ctx.tenant.id,
    actor_user_id: ctx.userId,
    action: "campus.profile.updated",
    entity_type: "tenant",
    entity_id: ctx.tenant.id,
    details: { name: parsed.data.name, shifts: parsed.data.shiftsEnabled },
  });

  revalidateSchoolAdminPaths(ctx.tenant.slug);
  return {
    success: true,
    message: "Campus profile and shift configuration updated.",
  };
}

export async function addSchoolStaffAction(
  slug: string,
  _prev: SchoolActionState,
  formData: FormData
): Promise<SchoolActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/staff",
  });

  if (!hasServiceRoleEnv()) {
    return {
      error:
        "SUPABASE_SERVICE_ROLE_KEY is missing in .env.local. It is required to provision new staff auth accounts.",
    };
  }

  const parsed = CreateStaffMemberSchema.safeParse({
    fullName: formData.get("fullName"),
    email: formData.get("email"),
    phone: formData.get("phone"),
    cnic: String(formData.get("cnic") ?? "").trim() || undefined,
    role: formData.get("role"),
    designation: String(formData.get("designation") ?? "").trim() || undefined,
    employeeCode: String(formData.get("employeeCode") ?? "").trim() || undefined,
    password: String(formData.get("password") ?? ""),
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const supabase = await createSupabaseServerClient();
  const admin = createSupabaseAdminClient();

  const [staffCountRes, planRes] = await Promise.all([
    supabase
      .from("tenant_memberships")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", ctx.tenant.id)
      .eq("is_active", true)
      .in("role", ["school_admin", "accountant", "teacher"]),
    ctx.tenant.subscription_plan_id
      ? supabase
          .from("subscription_plans")
          .select("max_staff")
          .eq("id", ctx.tenant.subscription_plan_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const quota = canAddStaffWithinPlan(
    staffCountRes.count ?? 0,
    planRes.data?.max_staff
  );
  if (!quota.allowed) {
    return {
      error: `Staff limit reached (${quota.limit} active staff on your current plan). Ask Platform Super Admin to upgrade your plan.`,
    };
  }

  const normalizedPhone = normalizePkPhone(parsed.data.phone) ?? parsed.data.phone;

  // Check if an account already exists for this email
  const { data: existingProfile } = await admin
    .from("profiles")
    .select("id, is_super_admin, default_tenant_id")
    .ilike("email", parsed.data.email)
    .maybeSingle();

  let targetUserId: string;
  let createdNewAuthUser = false;

  if (existingProfile) {
    if (existingProfile.is_super_admin) {
      return {
        error:
          "This email belongs to a platform Super Admin account and cannot be added as campus staff.",
      };
    }

    targetUserId = existingProfile.id as string;

    const { data: existingMembership } = await supabase
      .from("tenant_memberships")
      .select("id, is_active")
      .eq("tenant_id", ctx.tenant.id)
      .eq("user_id", targetUserId)
      .maybeSingle();

    if (existingMembership?.is_active) {
      return {
        error: "This user is already an active member of your school.",
      };
    }

    if (existingMembership && !existingMembership.is_active) {
      const { error: reactivateErr } = await supabase
        .from("tenant_memberships")
        .update({
          role: parsed.data.role,
          designation: parsed.data.designation || null,
          employee_code: parsed.data.employeeCode || null,
          is_active: true,
        })
        .eq("id", existingMembership.id)
        .eq("tenant_id", ctx.tenant.id);

      if (reactivateErr) {
        return { error: reactivateErr.message };
      }

      await supabase.from("audit_logs").insert({
        tenant_id: ctx.tenant.id,
        actor_user_id: ctx.userId,
        action: "staff.member.reactivated",
        entity_type: "tenant_membership",
        entity_id: existingMembership.id,
        details: { email: parsed.data.email, role: parsed.data.role },
      });

      revalidateSchoolAdminPaths(ctx.tenant.slug);
      return {
        success: true,
        message: `${parsed.data.fullName} reactivated as ${parsed.data.role}.`,
      };
    }
  } else {
    if (!parsed.data.password) {
      return {
        error: "Set an initial password (min 8 chars) for a new staff account.",
        fieldErrors: {
          password: ["Initial password (at least 8 characters) is required."],
        },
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
    });

    if (authErr || !authData.user) {
      return {
        error: authErr?.message || "Failed to create staff Auth account.",
      };
    }

    targetUserId = authData.user.id;
    createdNewAuthUser = true;

    const { error: profErr } = await admin
      .from("profiles")
      .update({
        full_name: parsed.data.fullName,
        phone: normalizedPhone,
        cnic: parsed.data.cnic || null,
        role: parsed.data.role,
        default_tenant_id: ctx.tenant.id,
      })
      .eq("id", targetUserId);

    if (profErr) {
      await admin.auth.admin.deleteUser(targetUserId);
      return { error: profErr.message };
    }
  }

  const { error: memErr } = await supabase.from("tenant_memberships").insert({
    tenant_id: ctx.tenant.id,
    user_id: targetUserId,
    role: parsed.data.role,
    is_active: true,
    designation: parsed.data.designation || null,
    employee_code: parsed.data.employeeCode || null,
    invited_by: ctx.userId,
  });

  if (memErr) {
    if (createdNewAuthUser) {
      await admin.auth.admin.deleteUser(targetUserId);
    }
    return { error: memErr.message };
  }

  await supabase.from("audit_logs").insert({
    tenant_id: ctx.tenant.id,
    actor_user_id: ctx.userId,
    action: "staff.member.added",
    entity_type: "tenant_membership",
    details: {
      email: parsed.data.email,
      role: parsed.data.role,
      createdNewAuthUser,
    },
  });

  revalidateSchoolAdminPaths(ctx.tenant.slug);
  return {
    success: true,
    message: createdNewAuthUser
      ? `Created login account and assigned ${parsed.data.fullName} as ${parsed.data.role}.`
      : `Linked existing account ${parsed.data.email} to ${ctx.tenant.name}.`,
  };
}

export async function updateSchoolStaffAction(
  slug: string,
  _prev: SchoolActionState,
  formData: FormData
): Promise<SchoolActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/staff",
  });

  const parsed = UpdateStaffMembershipSchema.safeParse({
    membershipId: formData.get("membershipId"),
    role: formData.get("role"),
    designation: String(formData.get("designation") ?? "").trim() || undefined,
    employeeCode: String(formData.get("employeeCode") ?? "").trim() || undefined,
    isActive: formData.get("isActive") === "true",
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const supabase = await createSupabaseServerClient();
  const { data: memberships } = await supabase
    .from("tenant_memberships")
    .select("id, user_id, role, is_active")
    .eq("tenant_id", ctx.tenant.id);

  const target = memberships?.find((m) => m.id === parsed.data.membershipId);
  if (!target) {
    return { error: "Staff membership record not found in your school." };
  }

  const activeSchoolAdminCount = (memberships ?? []).filter(
    (m) => m.is_active && m.role === "school_admin"
  ).length;

  const guard = canManageStaffTarget({
    actorUserId: ctx.userId,
    targetUserId: target.user_id as string,
    currentTargetRole: target.role as SchoolRole,
    currentTargetActive: Boolean(target.is_active),
    nextRole: parsed.data.role,
    nextActive: parsed.data.isActive,
    activeSchoolAdminCount,
  });

  if (!guard.allowed) {
    return { error: guard.reason };
  }

  // Enforce plan max_staff quota when reactivating a previously inactive account
  if (!target.is_active && parsed.data.isActive) {
    const activeStaffCount = (memberships ?? []).filter(
      (m) =>
        m.is_active &&
        (m.role === "school_admin" ||
          m.role === "accountant" ||
          m.role === "teacher")
    ).length;

    const { data: planRow } = ctx.tenant.subscription_plan_id
      ? await supabase
          .from("subscription_plans")
          .select("max_staff")
          .eq("id", ctx.tenant.subscription_plan_id)
          .maybeSingle()
      : { data: null };

    const quota = canAddStaffWithinPlan(activeStaffCount, planRow?.max_staff);
    if (!quota.allowed) {
      return {
        error: `Staff limit reached (${quota.limit} active staff on your current plan). Deactivate another member or upgrade your plan first.`,
      };
    }
  }

  const { error } = await supabase
    .from("tenant_memberships")
    .update({
      role: parsed.data.role,
      designation: parsed.data.designation || null,
      employee_code: parsed.data.employeeCode || null,
      is_active: parsed.data.isActive,
    })
    .eq("id", parsed.data.membershipId)
    .eq("tenant_id", ctx.tenant.id);

  if (error) {
    return { error: error.message };
  }

  await supabase.from("audit_logs").insert({
    tenant_id: ctx.tenant.id,
    actor_user_id: ctx.userId,
    action: "staff.member.updated",
    entity_type: "tenant_membership",
    entity_id: parsed.data.membershipId,
    details: {
      role: parsed.data.role,
      isActive: parsed.data.isActive,
    },
  });

  revalidateSchoolAdminPaths(ctx.tenant.slug);
  return {
    success: true,
    message: "Staff role and status updated.",
  };
}

export async function createAcademicYearAction(
  slug: string,
  _prev: SchoolActionState,
  formData: FormData
): Promise<SchoolActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/academics",
  });

  const parsed = AcademicYearSchema.safeParse({
    name: formData.get("name"),
    startDate: formData.get("startDate"),
    endDate: formData.get("endDate"),
    isCurrent: formData.get("isCurrent") === "on",
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const supabase = await createSupabaseServerClient();

  const { data: insertedYear, error: insertErr } = await supabase
    .from("academic_years")
    .insert({
      tenant_id: ctx.tenant.id,
      name: parsed.data.name,
      start_date: parsed.data.startDate,
      end_date: parsed.data.endDate,
      is_current: false,
    })
    .select("id")
    .single();

  if (insertErr || !insertedYear) {
    return {
      error: insertErr && isUniqueViolation(insertErr)
        ? `Academic year "${parsed.data.name}" already exists.`
        : insertErr?.message || "Failed to create academic year.",
    };
  }

  if (parsed.data.isCurrent) {
    const { error: clearErr } = await supabase
      .from("academic_years")
      .update({ is_current: false })
      .eq("tenant_id", ctx.tenant.id)
      .eq("is_current", true);

    if (clearErr) {
      return { error: clearErr.message };
    }

    const { error: setErr } = await supabase
      .from("academic_years")
      .update({ is_current: true })
      .eq("id", insertedYear.id)
      .eq("tenant_id", ctx.tenant.id);

    if (setErr) {
      return { error: setErr.message };
    }
  }

  revalidateSchoolAdminPaths(ctx.tenant.slug);
  return {
    success: true,
    message: `Academic year ${parsed.data.name} added.`,
  };
}

export async function setCurrentAcademicYearAction(
  slug: string,
  yearId: string
): Promise<SchoolActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/academics",
  });

  if (!z.uuid().safeParse(yearId).success) {
    return { error: "Invalid academic year ID." };
  }

  const supabase = await createSupabaseServerClient();
  const { error: clearErr } = await supabase
    .from("academic_years")
    .update({ is_current: false })
    .eq("tenant_id", ctx.tenant.id)
    .eq("is_current", true);

  if (clearErr) {
    return { error: clearErr.message };
  }

  const { error } = await supabase
    .from("academic_years")
    .update({ is_current: true })
    .eq("id", yearId)
    .eq("tenant_id", ctx.tenant.id);

  if (error) {
    return { error: error.message };
  }

  revalidateSchoolAdminPaths(ctx.tenant.slug);
  return { success: true, message: "Active academic year updated." };
}

export async function upsertSchoolClassAction(
  slug: string,
  _prev: SchoolActionState,
  formData: FormData
): Promise<SchoolActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/academics",
  });

  const rawClassId = String(formData.get("classId") ?? "").trim() || undefined;
  const parsed = SchoolClassSchema.safeParse({
    classId: rawClassId,
    name: formData.get("name"),
    levelOrder: formData.get("levelOrder"),
    defaultMonthlyFeePkr: formData.get("defaultMonthlyFeePkr"),
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const supabase = await createSupabaseServerClient();

  if (parsed.data.classId) {
    const { error } = await supabase
      .from("classes")
      .update({
        name: parsed.data.name,
        level_order: parsed.data.levelOrder,
        default_monthly_fee_pkr: parsed.data.defaultMonthlyFeePkr,
      })
      .eq("id", parsed.data.classId)
      .eq("tenant_id", ctx.tenant.id);

    if (error) {
      return {
        error: isUniqueViolation(error)
          ? `Class "${parsed.data.name}" already exists.`
          : error.message,
      };
    }
    revalidateSchoolAdminPaths(ctx.tenant.slug);
    return { success: true, message: `Updated ${parsed.data.name}.` };
  }

  const { error } = await supabase.from("classes").insert({
    tenant_id: ctx.tenant.id,
    name: parsed.data.name,
    level_order: parsed.data.levelOrder,
    default_monthly_fee_pkr: parsed.data.defaultMonthlyFeePkr,
  });

  if (error) {
    return {
      error: isUniqueViolation(error)
        ? `Class "${parsed.data.name}" already exists.`
        : error.message,
    };
  }
  revalidateSchoolAdminPaths(ctx.tenant.slug);
  return { success: true, message: `Added class ${parsed.data.name}.` };
}

export async function deleteSchoolClassAction(
  slug: string,
  classId: string
): Promise<SchoolActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/academics",
  });

  if (!z.uuid().safeParse(classId).success) {
    return { error: "Invalid class ID." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("classes")
    .delete()
    .eq("id", classId)
    .eq("tenant_id", ctx.tenant.id);

  if (error) {
    return {
      error:
        "Cannot delete this class while students, inquiries, or fee structures depend on it.",
    };
  }

  revalidateSchoolAdminPaths(ctx.tenant.slug);
  return { success: true, message: "Class removed." };
}

export async function upsertSchoolSectionAction(
  slug: string,
  _prev: SchoolActionState,
  formData: FormData
): Promise<SchoolActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/academics",
  });

  const rawSectionId =
    String(formData.get("sectionId") ?? "").trim() || undefined;
  const parsed = SchoolSectionSchema.safeParse({
    sectionId: rawSectionId,
    classId: formData.get("classId"),
    name: formData.get("name"),
    shift: formData.get("shift"),
    capacity: formData.get("capacity"),
    classTeacherUserId: formData.get("classTeacherUserId"),
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const supabase = await createSupabaseServerClient();

  const { data: classRow } = await supabase
    .from("classes")
    .select("id")
    .eq("id", parsed.data.classId)
    .eq("tenant_id", ctx.tenant.id)
    .maybeSingle();

  if (!classRow) {
    return { error: "Selected class does not belong to your school." };
  }

  if (parsed.data.classTeacherUserId) {
    const { data: teacherMember } = await supabase
      .from("tenant_memberships")
      .select("id")
      .eq("tenant_id", ctx.tenant.id)
      .eq("user_id", parsed.data.classTeacherUserId)
      .eq("is_active", true)
      .in("role", ["teacher", "school_admin"])
      .maybeSingle();

    if (!teacherMember) {
      return { error: "Selected class teacher is not active in your campus." };
    }
  }

  if (parsed.data.sectionId) {
    const { error } = await supabase
      .from("sections")
      .update({
        class_id: parsed.data.classId,
        name: parsed.data.name,
        shift: parsed.data.shift,
        capacity: parsed.data.capacity,
        class_teacher_user_id: parsed.data.classTeacherUserId || null,
      })
      .eq("id", parsed.data.sectionId)
      .eq("tenant_id", ctx.tenant.id);

    if (error) {
      return {
        error: isUniqueViolation(error)
          ? `Section "${parsed.data.name}" (${parsed.data.shift}) already exists in this class.`
          : error.message,
      };
    }
    revalidateSchoolAdminPaths(ctx.tenant.slug);
    return { success: true, message: `Updated section ${parsed.data.name}.` };
  }

  const { error } = await supabase.from("sections").insert({
    tenant_id: ctx.tenant.id,
    class_id: parsed.data.classId,
    name: parsed.data.name,
    shift: parsed.data.shift,
    capacity: parsed.data.capacity,
    class_teacher_user_id: parsed.data.classTeacherUserId || null,
  });

  if (error) {
    return {
      error: isUniqueViolation(error)
        ? `Section "${parsed.data.name}" (${parsed.data.shift}) already exists in this class.`
        : error.message,
    };
  }
  revalidateSchoolAdminPaths(ctx.tenant.slug);
  return {
    success: true,
    message: `Section ${parsed.data.name} (${parsed.data.shift}) created.`,
  };
}

export async function deleteSchoolSectionAction(
  slug: string,
  sectionId: string
): Promise<SchoolActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/academics",
  });

  if (!z.uuid().safeParse(sectionId).success) {
    return { error: "Invalid section ID." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("sections")
    .delete()
    .eq("id", sectionId)
    .eq("tenant_id", ctx.tenant.id);

  if (error) {
    return { error: error.message };
  }

  revalidateSchoolAdminPaths(ctx.tenant.slug);
  return { success: true, message: "Section removed." };
}

export async function createSubjectAction(
  slug: string,
  _prev: SchoolActionState,
  formData: FormData
): Promise<SchoolActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/academics",
  });

  const parsed = SubjectSchema.safeParse({
    name: formData.get("name"),
    code: String(formData.get("code") ?? "").trim() || undefined,
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("subjects").insert({
    tenant_id: ctx.tenant.id,
    name: parsed.data.name,
    code: parsed.data.code || null,
  });

  if (error) {
    return {
      error: isUniqueViolation(error)
        ? `Subject "${parsed.data.name}" already exists.`
        : error.message,
    };
  }
  revalidateSchoolAdminPaths(ctx.tenant.slug);
  return { success: true, message: `Subject ${parsed.data.name} added.` };
}

export async function seedDefaultPakistaniSubjectsAction(
  slug: string
): Promise<SchoolActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/academics",
  });

  const supabase = await createSupabaseServerClient();
  const { data: existing } = await supabase
    .from("subjects")
    .select("name")
    .eq("tenant_id", ctx.tenant.id);

  const existingNames = new Set(
    (existing ?? []).map((s) => String(s.name).toLowerCase())
  );
  const toInsert = DEFAULT_PAKISTANI_SUBJECTS.filter(
    (sub) => !existingNames.has(sub.name.toLowerCase())
  ).map((sub) => ({
    tenant_id: ctx.tenant.id,
    name: sub.name,
    code: sub.code,
  }));

  if (toInsert.length === 0) {
    return {
      success: true,
      message: "All standard Pakistani subjects are already configured.",
    };
  }

  const { error } = await supabase.from("subjects").insert(toInsert);
  if (error) return { error: error.message };

  revalidateSchoolAdminPaths(ctx.tenant.slug);
  return {
    success: true,
    message: `Added ${toInsert.length} standard subjects.`,
  };
}

export async function deleteSubjectAction(
  slug: string,
  subjectId: string
): Promise<SchoolActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/academics",
  });

  if (!z.uuid().safeParse(subjectId).success) {
    return { error: "Invalid subject ID." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("subjects")
    .delete()
    .eq("id", subjectId)
    .eq("tenant_id", ctx.tenant.id);

  if (error) return { error: error.message };
  revalidateSchoolAdminPaths(ctx.tenant.slug);
  return { success: true, message: "Subject deleted." };
}

export async function assignClassSubjectAction(
  slug: string,
  _prev: SchoolActionState,
  formData: FormData
): Promise<SchoolActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/academics",
  });

  const parsed = AssignClassSubjectSchema.safeParse({
    classId: formData.get("classId"),
    subjectId: formData.get("subjectId"),
    totalMarks: formData.get("totalMarks"),
    passingMarks: formData.get("passingMarks"),
    teacherUserId: formData.get("teacherUserId"),
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const supabase = await createSupabaseServerClient();

  const [clsCheck, subCheck] = await Promise.all([
    supabase
      .from("classes")
      .select("id")
      .eq("id", parsed.data.classId)
      .eq("tenant_id", ctx.tenant.id)
      .maybeSingle(),
    supabase
      .from("subjects")
      .select("id")
      .eq("id", parsed.data.subjectId)
      .eq("tenant_id", ctx.tenant.id)
      .maybeSingle(),
  ]);

  if (!clsCheck.data || !subCheck.data) {
    return { error: "Selected class or subject does not belong to your school." };
  }

  if (parsed.data.teacherUserId) {
    const { data: teacherMember } = await supabase
      .from("tenant_memberships")
      .select("id")
      .eq("tenant_id", ctx.tenant.id)
      .eq("user_id", parsed.data.teacherUserId)
      .eq("is_active", true)
      .in("role", ["teacher", "school_admin"])
      .maybeSingle();

    if (!teacherMember) {
      return { error: "Selected subject teacher is not active in your campus." };
    }
  }

  const { error } = await supabase.from("class_subjects").upsert(
    {
      tenant_id: ctx.tenant.id,
      class_id: parsed.data.classId,
      subject_id: parsed.data.subjectId,
      total_marks: parsed.data.totalMarks,
      passing_marks: parsed.data.passingMarks,
      teacher_user_id: parsed.data.teacherUserId || null,
    },
    { onConflict: "tenant_id,class_id,subject_id" }
  );

  if (error) return { error: error.message };
  revalidateSchoolAdminPaths(ctx.tenant.slug);
  return {
    success: true,
    message: "Subject assigned to class curriculum.",
  };
}

export async function removeClassSubjectAction(
  slug: string,
  assignmentId: string
): Promise<SchoolActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/academics",
  });

  if (!z.uuid().safeParse(assignmentId).success) {
    return { error: "Invalid class-subject assignment ID." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("class_subjects")
    .delete()
    .eq("id", assignmentId)
    .eq("tenant_id", ctx.tenant.id);

  if (error) return { error: error.message };
  revalidateSchoolAdminPaths(ctx.tenant.slug);
  return { success: true, message: "Removed subject from class." };
}
