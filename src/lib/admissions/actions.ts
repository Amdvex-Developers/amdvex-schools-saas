"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import * as z from "zod";
import { requireTenantSession } from "@/lib/auth/dal";
import { hasServiceRoleEnv } from "@/lib/env";
import { normalizeCnic, normalizePkPhone } from "@/lib/pk-format";
import {
  AddLifecycleEventSchema,
  BulkPromoteStudentsSchema,
  canAdmitStudentsWithinPlan,
  CERTIFICATE_TYPE_LABELS,
  ConvertInquiryToStudentSchema,
  CreateInquirySchema,
  DirectAdmitStudentSchema,
  extractHighestSequenceNumber,
  findMatchingFamily,
  formatSequentialCode,
  IssueCertificateSchema,
  LinkStudentToFamilyByCnicSchema,
  RecordEntryTestSchema,
  UpdateFamilyKinshipSchema,
  UpdateStudentSchema,
} from "@/lib/admissions/schemas";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "@/lib/supabase/server";
import type {
  AcademicYear,
  AdmissionInquiry,
  CertificateType,
  Family,
  LifecycleEventType,
  SchoolClass,
  Student,
  Tenant,
} from "@/types/database";

export interface AdmissionsActionState {
  success?: boolean;
  message?: string;
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  createdId?: string;
  createdCode?: string;
}

const CERTIFICATE_PREFIX: Record<CertificateType, string> = {
  slc: "SLC",
  character: "CHR",
  bonafide: "BNF",
};

const CERTIFICATE_EVENT: Record<CertificateType, LifecycleEventType> = {
  slc: "slc_issued",
  character: "character_cert_issued",
  bonafide: "bonafide_issued",
};

function revalidateAdmissionsPaths(slug: string, studentId?: string) {
  const base = `/tenant/${slug}`;
  revalidatePath(base, "layout");
  revalidatePath(`${base}/admin`);
  revalidatePath(`${base}/admin/admissions`);
  revalidatePath(`${base}/admin/students`);
  revalidatePath(`${base}/admin/students/promote`);
  revalidatePath(`${base}/admin/certificates`);
  if (studentId) {
    revalidatePath(`${base}/admin/students/${studentId}`);
  }
}

function failValidation(error: z.ZodError): AdmissionsActionState {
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

async function generateNextTenantCode(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  table: "admission_inquiries" | "families" | "students" | "student_certificates",
  column: "inquiry_no" | "family_code" | "admission_no" | "certificate_no",
  tenantId: string,
  prefix: string
): Promise<string> {
  const year = new Date().getFullYear();
  const prefixWithYear = `${prefix}-${year}-`;

  const { data } = await supabase
    .from(table)
    .select(column)
    .eq("tenant_id", tenantId)
    .like(column, `${prefixWithYear}%`);

  const codes = ((data ?? []) as unknown as Array<Record<string, unknown>>)
    .map((row) => String(row[column] ?? ""))
    .filter(Boolean);

  const highest = extractHighestSequenceNumber(codes, prefixWithYear);
  return formatSequentialCode(prefix, year, highest + 1);
}

async function provisionParentPortalUser(options: {
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
  tenant: Tenant;
  actorUserId: string;
  email: string;
  password?: string;
  fullName: string;
  phone: string;
  cnic?: string;
}): Promise<
  | { ok: true; userId: string; createdNewAuthUser: boolean }
  | { ok: false; state: AdmissionsActionState }
> {
  if (!hasServiceRoleEnv()) {
    return {
      ok: false,
      state: {
        error:
          "Creating a Parent Portal login requires SUPABASE_SERVICE_ROLE_KEY in .env.local.",
      },
    };
  }

  const admin = createSupabaseAdminClient();
  const cleanEmail = options.email.trim().toLowerCase();

  const { data: existingProfile } = await admin
    .from("profiles")
    .select("id, is_super_admin")
    .ilike("email", cleanEmail)
    .maybeSingle();

  if (existingProfile) {
    if (existingProfile.is_super_admin) {
      return {
        ok: false,
        state: {
          error:
            "This email belongs to a platform Super Admin and cannot be assigned as a Parent Portal account.",
          fieldErrors: {
            parentEmail: ["Use a parent email address instead of a Super Admin account."],
          },
        },
      };
    }

    const userId = existingProfile.id as string;
    const { data: membership } = await options.supabase
      .from("tenant_memberships")
      .select("id, role, is_active")
      .eq("tenant_id", options.tenant.id)
      .eq("user_id", userId)
      .maybeSingle();

    if (membership) {
      if (membership.role !== "parent") {
        return {
          ok: false,
          state: {
            error: `This email is already assigned the ${membership.role} role in ${options.tenant.name}. Use a dedicated email for Parent Portal access.`,
            fieldErrors: {
              parentEmail: ["Email already assigned to a staff member in this school."],
            },
          },
        };
      }

      if (!membership.is_active) {
        const { error: reactivateErr } = await options.supabase
          .from("tenant_memberships")
          .update({ is_active: true })
          .eq("id", membership.id)
          .eq("tenant_id", options.tenant.id);

        if (reactivateErr) {
          return { ok: false, state: { error: reactivateErr.message } };
        }
      }

      return { ok: true, userId, createdNewAuthUser: false };
    }

    const { error: memErr } = await options.supabase
      .from("tenant_memberships")
      .insert({
        tenant_id: options.tenant.id,
        user_id: userId,
        role: "parent",
        is_active: true,
        invited_by: options.actorUserId,
      });

    if (memErr) {
      return { ok: false, state: { error: memErr.message } };
    }

    return { ok: true, userId, createdNewAuthUser: false };
  }

  if (!options.password) {
    return {
      ok: false,
      state: {
        error: "Set an initial password (8+ chars) for the new Parent Portal account.",
        fieldErrors: {
          parentPassword: ["Initial password (at least 8 characters) is required."],
        },
      },
    };
  }

  const { data: authData, error: authErr } = await admin.auth.admin.createUser({
    email: cleanEmail,
    password: options.password,
    email_confirm: true,
    user_metadata: {
      full_name: options.fullName,
      phone: options.phone,
    },
  });

  if (authErr || !authData.user) {
    return {
      ok: false,
      state: {
        error: authErr?.message || "Failed to create Parent Portal Auth account.",
      },
    };
  }

  const newUserId = authData.user.id;

  const { error: profErr } = await admin
    .from("profiles")
    .update({
      full_name: options.fullName,
      phone: options.phone,
      cnic: options.cnic || null,
      role: "parent",
      default_tenant_id: options.tenant.id,
    })
    .eq("id", newUserId);

  if (profErr) {
    await admin.auth.admin.deleteUser(newUserId);
    return { ok: false, state: { error: profErr.message } };
  }

  const { error: memErr } = await options.supabase
    .from("tenant_memberships")
    .insert({
      tenant_id: options.tenant.id,
      user_id: newUserId,
      role: "parent",
      is_active: true,
      invited_by: options.actorUserId,
    });

  if (memErr) {
    await admin.auth.admin.deleteUser(newUserId);
    return { ok: false, state: { error: memErr.message } };
  }

  return { ok: true, userId: newUserId, createdNewAuthUser: true };
}

async function recalculateFamilySiblingOrders(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  tenantId: string,
  familyId: string
) {
  const { data: siblings } = await supabase
    .from("students")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("family_id", familyId)
    .order("admission_date", { ascending: true })
    .order("created_at", { ascending: true });

  const list = (siblings ?? []) as Array<{ id: string }>;
  await Promise.all(
    list.map((st, index) =>
      supabase
        .from("students")
        .update({ sibling_order: index + 1 })
        .eq("id", st.id)
        .eq("tenant_id", tenantId)
    )
  );
}

async function admitStudentCore(options: {
  slug: string;
  tenant: Tenant;
  actorUserId: string;
  parsed: z.infer<typeof DirectAdmitStudentSchema>;
  sourceInquiryId?: string;
}): Promise<
  | {
      ok: true;
      studentId: string;
      admissionNo: string;
      familyId: string;
      familyCode: string;
      siblingOrder: number;
      matchedExistingFamily: boolean;
    }
  | { ok: false; state: AdmissionsActionState }
> {
  const supabase = await createSupabaseServerClient();
  const data = options.parsed;
  const fatherCnic = normalizeCnic(data.fatherCnic);
  const fatherPhone = normalizePkPhone(data.fatherPhone) ?? data.fatherPhone;
  const motherPhone = data.motherPhone
    ? (normalizePkPhone(data.motherPhone) ?? data.motherPhone)
    : null;
  const bFormNo = data.bFormNo ? normalizeCnic(data.bFormNo) : null;

  const [activeStudentsRes, planRes, classRes, yearsRes, familiesRes] =
    await Promise.all([
      supabase
        .from("students")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", options.tenant.id)
        .eq("status", "active"),
      options.tenant.subscription_plan_id
        ? supabase
            .from("subscription_plans")
            .select("max_students")
            .eq("id", options.tenant.subscription_plan_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      supabase
        .from("classes")
        .select("id, name")
        .eq("tenant_id", options.tenant.id)
        .eq("id", data.classId)
        .maybeSingle(),
      supabase
        .from("academic_years")
        .select("id, is_current")
        .eq("tenant_id", options.tenant.id),
      supabase
        .from("families")
        .select("id, family_code, father_cnic, father_phone, sibling_discount_percent, parent_user_id")
        .eq("tenant_id", options.tenant.id),
    ]);

  const effectiveLimit =
    options.tenant.max_students_override ??
    (planRes.data as { max_students: number | null } | null)?.max_students ??
    null;
  const quota = canAdmitStudentsWithinPlan(
    activeStudentsRes.count ?? 0,
    1,
    effectiveLimit
  );

  if (!quota.allowed) {
    return {
      ok: false,
      state: {
        error: `Student enrollment limit reached (${quota.limit} active students on your plan). Ask Platform Super Admin to increase your quota.`,
      },
    };
  }

  const targetClass = classRes.data as Pick<SchoolClass, "id" | "name"> | null;
  if (!targetClass) {
    return {
      ok: false,
      state: {
        error: "Selected class does not belong to this school.",
        fieldErrors: { classId: ["Select a valid campus class."] },
      },
    };
  }

  if (data.sectionId) {
    const { data: secRow } = await supabase
      .from("sections")
      .select("id, class_id")
      .eq("tenant_id", options.tenant.id)
      .eq("id", data.sectionId)
      .maybeSingle();

    if (!secRow || secRow.class_id !== targetClass.id) {
      return {
        ok: false,
        state: {
          error: "Selected section does not belong to the chosen class.",
          fieldErrors: { sectionId: ["Select a section inside this class."] },
        },
      };
    }
  }

  const academicYears = (yearsRes.data as Array<Pick<AcademicYear, "id" | "is_current">> | null) ?? [];
  const resolvedYearId =
    data.academicYearId && academicYears.some((y) => y.id === data.academicYearId)
      ? data.academicYearId
      : academicYears.find((y) => y.is_current)?.id ?? null;

  const existingFamilies =
    (familiesRes.data as Array<
      Pick<
        Family,
        | "id"
        | "family_code"
        | "father_cnic"
        | "father_phone"
        | "sibling_discount_percent"
        | "parent_user_id"
      >
    > | null) ?? [];

  const matched = findMatchingFamily(existingFamilies, fatherCnic, fatherPhone);
  const matchedFull = matched
    ? existingFamilies.find((f) => f.id === matched.id) ?? null
    : null;

  let provisionedUserId: string | null = matchedFull?.parent_user_id ?? null;
  let createdAuthUserId: string | null = null;

  if (data.createParentLogin && data.parentEmail && !matchedFull?.parent_user_id) {
    const prov = await provisionParentPortalUser({
      supabase,
      tenant: options.tenant,
      actorUserId: options.actorUserId,
      email: data.parentEmail,
      password: data.parentPassword,
      fullName: data.fatherName,
      phone: fatherPhone,
      cnic: fatherCnic,
    });
    if (!prov.ok) {
      return prov;
    }
    provisionedUserId = prov.userId;
    if (prov.createdNewAuthUser) {
      createdAuthUserId = prov.userId;
    }
  }

  const rollbackAuthIfCreated = async () => {
    if (createdAuthUserId && hasServiceRoleEnv()) {
      await createSupabaseAdminClient().auth.admin.deleteUser(createdAuthUserId);
    }
  };

  let familyId: string;
  let familyCode: string;
  let createdNewFamilyId: string | null = null;
  let siblingOrder = 1;

  if (matchedFull) {
    familyId = matchedFull.id;
    familyCode = matchedFull.family_code;

    const { count: existingSibCount } = await supabase
      .from("students")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", options.tenant.id)
      .eq("family_id", familyId);

    siblingOrder = (existingSibCount ?? 0) + 1;

    const familyUpdates: Record<string, unknown> = {};
    if (
      data.siblingDiscountPercent > 0 &&
      data.siblingDiscountPercent !== Number(matchedFull.sibling_discount_percent)
    ) {
      familyUpdates.sibling_discount_percent = data.siblingDiscountPercent;
    }
    if (provisionedUserId && !matchedFull.parent_user_id) {
      familyUpdates.parent_user_id = provisionedUserId;
    }
    if (Object.keys(familyUpdates).length > 0) {
      await supabase
        .from("families")
        .update(familyUpdates)
        .eq("id", familyId)
        .eq("tenant_id", options.tenant.id);
    }
  } else {
    familyCode = await generateNextTenantCode(
      supabase,
      "families",
      "family_code",
      options.tenant.id,
      "FAM"
    );

    const { data: newFam, error: famErr } = await supabase
      .from("families")
      .insert({
        tenant_id: options.tenant.id,
        family_code: familyCode,
        father_name: data.fatherName,
        father_cnic: fatherCnic,
        father_phone: fatherPhone,
        mother_name: data.motherName || null,
        mother_phone: motherPhone,
        email: data.parentEmail?.trim().toLowerCase() || null,
        address: data.address || null,
        city: data.city || options.tenant.city,
        parent_user_id: provisionedUserId,
        sibling_discount_percent: data.siblingDiscountPercent,
      })
      .select("id")
      .single();

    if (famErr || !newFam) {
      await rollbackAuthIfCreated();
      return {
        ok: false,
        state: {
          error:
            famErr && isUniqueViolation(famErr)
              ? `A household with Father CNIC ${fatherCnic} already exists.`
              : famErr?.message || "Failed to create household record.",
        },
      };
    }

    familyId = newFam.id as string;
    createdNewFamilyId = familyId;
  }

  const admissionNo = await generateNextTenantCode(
    supabase,
    "students",
    "admission_no",
    options.tenant.id,
    "ADM"
  );

  const admissionDate =
    data.admissionDate || new Date().toISOString().slice(0, 10);

  const { data: insertedStudent, error: studentErr } = await supabase
    .from("students")
    .insert({
      tenant_id: options.tenant.id,
      family_id: familyId,
      admission_no: admissionNo,
      roll_no: data.rollNo || null,
      full_name: data.studentName,
      date_of_birth: data.dateOfBirth,
      gender: data.gender,
      b_form_no: bFormNo,
      academic_year_id: resolvedYearId,
      class_id: targetClass.id,
      section_id: data.sectionId || null,
      shift: data.shift,
      admission_date: admissionDate,
      status: "active",
      blood_group: data.bloodGroup || null,
      medical_notes: data.medicalNotes || null,
      address: data.address || null,
      sibling_order: siblingOrder,
    })
    .select("id")
    .single();

  if (studentErr || !insertedStudent) {
    if (createdNewFamilyId) {
      await supabase
        .from("families")
        .delete()
        .eq("id", createdNewFamilyId)
        .eq("tenant_id", options.tenant.id);
    }
    await rollbackAuthIfCreated();
    return {
      ok: false,
      state: {
        error:
          studentErr && isUniqueViolation(studentErr)
            ? `Admission number ${admissionNo} collided; please submit again.`
            : studentErr?.message || "Failed to admit student.",
      },
    };
  }

  const studentId = insertedStudent.id as string;

  await supabase.from("student_lifecycle_events").insert({
    tenant_id: options.tenant.id,
    student_id: studentId,
    event_type: "admitted",
    to_class_id: targetClass.id,
    to_section_id: data.sectionId || null,
    academic_year_id: resolvedYearId,
    description: matchedFull
      ? `Admitted to ${targetClass.name} and linked as sibling #${siblingOrder} in household ${familyCode}.`
      : `Admitted to ${targetClass.name} under new household ${familyCode}.`,
    metadata: {
      admission_no: admissionNo,
      family_code: familyCode,
      sibling_order: siblingOrder,
      source_inquiry_id: options.sourceInquiryId ?? null,
    },
    performed_by: options.actorUserId,
  });

  await supabase.from("audit_logs").insert({
    tenant_id: options.tenant.id,
    actor_user_id: options.actorUserId,
    action: "student.admitted",
    entity_type: "student",
    entity_id: studentId,
    details: {
      admission_no: admissionNo,
      family_code: familyCode,
      class_name: targetClass.name,
      sibling_order: siblingOrder,
      source_inquiry_id: options.sourceInquiryId ?? null,
    },
  });

  return {
    ok: true,
    studentId,
    admissionNo,
    familyId,
    familyCode,
    siblingOrder,
    matchedExistingFamily: Boolean(matchedFull),
  };
}

export async function createInquiryAction(
  slug: string,
  _prev: AdmissionsActionState,
  formData: FormData
): Promise<AdmissionsActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/admissions",
  });

  const parsed = CreateInquirySchema.safeParse({
    studentName: formData.get("studentName"),
    fatherName: formData.get("fatherName"),
    fatherCnic: String(formData.get("fatherCnic") ?? "").trim() || undefined,
    fatherPhone: formData.get("fatherPhone"),
    dateOfBirth: String(formData.get("dateOfBirth") ?? "").trim() || undefined,
    gender: String(formData.get("gender") ?? "").trim() || undefined,
    desiredClassId:
      String(formData.get("desiredClassId") ?? "").trim() || undefined,
    preferredShift: formData.get("preferredShift") || "morning",
    previousSchool:
      String(formData.get("previousSchool") ?? "").trim() || undefined,
    entryTestDate:
      String(formData.get("entryTestDate") ?? "").trim() || undefined,
    entryTestRemarks:
      String(formData.get("entryTestRemarks") ?? "").trim() || undefined,
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const supabase = await createSupabaseServerClient();

  if (parsed.data.desiredClassId) {
    const { data: cls } = await supabase
      .from("classes")
      .select("id")
      .eq("tenant_id", ctx.tenant.id)
      .eq("id", parsed.data.desiredClassId)
      .maybeSingle();

    if (!cls) {
      return {
        error: "Selected desired class does not belong to this school.",
        fieldErrors: { desiredClassId: ["Select a valid class."] },
      };
    }
  }

  const inquiryNo = await generateNextTenantCode(
    supabase,
    "admission_inquiries",
    "inquiry_no",
    ctx.tenant.id,
    "INQ"
  );

  const normalizedPhone =
    normalizePkPhone(parsed.data.fatherPhone) ?? parsed.data.fatherPhone;
  const fatherCnic = parsed.data.fatherCnic
    ? normalizeCnic(parsed.data.fatherCnic)
    : null;

  const entryTestIso = parsed.data.entryTestDate
    ? new Date(parsed.data.entryTestDate).toISOString()
    : null;

  const status = entryTestIso ? "entry_test_scheduled" : "new";

  const { data: inserted, error } = await supabase
    .from("admission_inquiries")
    .insert({
      tenant_id: ctx.tenant.id,
      inquiry_no: inquiryNo,
      student_name: parsed.data.studentName,
      father_name: parsed.data.fatherName,
      father_cnic: fatherCnic,
      father_phone: normalizedPhone,
      date_of_birth: parsed.data.dateOfBirth || null,
      gender: parsed.data.gender || null,
      desired_class_id: parsed.data.desiredClassId || null,
      preferred_shift: parsed.data.preferredShift,
      previous_school: parsed.data.previousSchool || null,
      entry_test_date: entryTestIso,
      entry_test_remarks: parsed.data.entryTestRemarks || null,
      status,
      created_by: ctx.userId,
    })
    .select("id")
    .single();

  if (error || !inserted) {
    return {
      error:
        error && isUniqueViolation(error)
          ? `Inquiry code ${inquiryNo} collided; please submit again.`
          : error?.message || "Failed to log admission inquiry.",
    };
  }

  await supabase.from("audit_logs").insert({
    tenant_id: ctx.tenant.id,
    actor_user_id: ctx.userId,
    action: "admission.inquiry.created",
    entity_type: "admission_inquiry",
    entity_id: inserted.id,
    details: { inquiry_no: inquiryNo, student_name: parsed.data.studentName },
  });

  revalidateAdmissionsPaths(ctx.tenant.slug);
  return {
    success: true,
    createdId: inserted.id as string,
    createdCode: inquiryNo,
    message: `Logged walk-in inquiry ${inquiryNo} for ${parsed.data.studentName}.`,
  };
}

export async function recordEntryTestAction(
  slug: string,
  _prev: AdmissionsActionState,
  formData: FormData
): Promise<AdmissionsActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/admissions",
  });

  const parsed = RecordEntryTestSchema.safeParse({
    inquiryId: formData.get("inquiryId"),
    status: formData.get("status"),
    entryTestDate:
      String(formData.get("entryTestDate") ?? "").trim() || undefined,
    totalMarks: formData.get("totalMarks") ?? "",
    obtainedMarks: formData.get("obtainedMarks") ?? "",
    remarks: String(formData.get("remarks") ?? "").trim() || undefined,
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const supabase = await createSupabaseServerClient();
  const { data: existing } = await supabase
    .from("admission_inquiries")
    .select("id, inquiry_no, status")
    .eq("tenant_id", ctx.tenant.id)
    .eq("id", parsed.data.inquiryId)
    .maybeSingle();

  if (!existing) {
    return { error: "Inquiry not found for this school." };
  }
  if (existing.status === "converted") {
    return { error: "This inquiry has already been converted to an admitted student." };
  }

  const totalMarks =
    typeof parsed.data.totalMarks === "number" ? parsed.data.totalMarks : null;
  const obtainedMarks =
    typeof parsed.data.obtainedMarks === "number"
      ? parsed.data.obtainedMarks
      : null;

  const { error } = await supabase
    .from("admission_inquiries")
    .update({
      status: parsed.data.status,
      entry_test_date: parsed.data.entryTestDate
        ? new Date(parsed.data.entryTestDate).toISOString()
        : null,
      entry_test_total_marks: totalMarks,
      entry_test_obtained_marks: obtainedMarks,
      entry_test_remarks: parsed.data.remarks || null,
    })
    .eq("id", existing.id)
    .eq("tenant_id", ctx.tenant.id);

  if (error) {
    return { error: error.message };
  }

  await supabase.from("audit_logs").insert({
    tenant_id: ctx.tenant.id,
    actor_user_id: ctx.userId,
    action: "admission.inquiry.test_updated",
    entity_type: "admission_inquiry",
    entity_id: existing.id,
    details: {
      inquiry_no: existing.inquiry_no,
      status: parsed.data.status,
      obtained_marks: obtainedMarks,
      total_marks: totalMarks,
    },
  });

  revalidateAdmissionsPaths(ctx.tenant.slug);
  return {
    success: true,
    message: `Updated entry test record for ${existing.inquiry_no}.`,
  };
}

function parseAdmissionCoreFormData(formData: FormData) {
  return {
    studentName: formData.get("studentName"),
    dateOfBirth: formData.get("dateOfBirth"),
    gender: formData.get("gender"),
    bFormNo: String(formData.get("bFormNo") ?? "").trim() || undefined,
    classId: formData.get("classId"),
    sectionId: String(formData.get("sectionId") ?? "").trim() || undefined,
    academicYearId:
      String(formData.get("academicYearId") ?? "").trim() || undefined,
    shift: formData.get("shift") || "morning",
    admissionDate:
      String(formData.get("admissionDate") ?? "").trim() || undefined,
    rollNo: String(formData.get("rollNo") ?? "").trim() || undefined,
    bloodGroup: String(formData.get("bloodGroup") ?? "").trim() || undefined,
    medicalNotes:
      String(formData.get("medicalNotes") ?? "").trim() || undefined,
    address: String(formData.get("address") ?? "").trim() || undefined,
    fatherName: formData.get("fatherName"),
    fatherCnic: formData.get("fatherCnic"),
    fatherPhone: formData.get("fatherPhone"),
    motherName: String(formData.get("motherName") ?? "").trim() || undefined,
    motherPhone: String(formData.get("motherPhone") ?? "").trim() || undefined,
    city: String(formData.get("city") ?? "").trim() || undefined,
    siblingDiscountPercent: formData.get("siblingDiscountPercent") ?? 0,
    createParentLogin: formData.get("createParentLogin") === "on",
    parentEmail: String(formData.get("parentEmail") ?? "").trim() || undefined,
    parentPassword: String(formData.get("parentPassword") ?? "") || undefined,
  };
}

export async function convertInquiryToStudentAction(
  slug: string,
  _prev: AdmissionsActionState,
  formData: FormData
): Promise<AdmissionsActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/admissions",
  });

  const parsed = ConvertInquiryToStudentSchema.safeParse({
    inquiryId: formData.get("inquiryId"),
    ...parseAdmissionCoreFormData(formData),
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const supabase = await createSupabaseServerClient();
  const { data: inquiry } = await supabase
    .from("admission_inquiries")
    .select("id, inquiry_no, status, converted_student_id")
    .eq("tenant_id", ctx.tenant.id)
    .eq("id", parsed.data.inquiryId)
    .maybeSingle();

  const inquiryRow = inquiry as Pick<
    AdmissionInquiry,
    "id" | "inquiry_no" | "status" | "converted_student_id"
  > | null;

  if (!inquiryRow) {
    return { error: "Inquiry record not found." };
  }
  if (inquiryRow.status === "converted" || inquiryRow.converted_student_id) {
    return { error: `Inquiry ${inquiryRow.inquiry_no} was already admitted.` };
  }

  const admitted = await admitStudentCore({
    slug: ctx.tenant.slug,
    tenant: ctx.tenant,
    actorUserId: ctx.userId,
    parsed: parsed.data,
    sourceInquiryId: inquiryRow.id,
  });

  if (!admitted.ok) {
    return admitted.state;
  }

  const { error: updateInqErr } = await supabase
    .from("admission_inquiries")
    .update({
      status: "converted",
      converted_student_id: admitted.studentId,
    })
    .eq("id", inquiryRow.id)
    .eq("tenant_id", ctx.tenant.id);

  if (updateInqErr) {
    return { error: updateInqErr.message };
  }

  revalidateAdmissionsPaths(ctx.tenant.slug, admitted.studentId);
  return {
    success: true,
    createdId: admitted.studentId,
    createdCode: admitted.admissionNo,
    message: admitted.matchedExistingFamily
      ? `Converted ${inquiryRow.inquiry_no} -> ${admitted.admissionNo} and linked as Sibling #${admitted.siblingOrder} (${admitted.familyCode}).`
      : `Converted ${inquiryRow.inquiry_no} -> ${admitted.admissionNo} under new household ${admitted.familyCode}.`,
  };
}

export async function admitStudentDirectAction(
  slug: string,
  _prev: AdmissionsActionState,
  formData: FormData
): Promise<AdmissionsActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/students",
  });

  const parsed = DirectAdmitStudentSchema.safeParse(
    parseAdmissionCoreFormData(formData)
  );

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const admitted = await admitStudentCore({
    slug: ctx.tenant.slug,
    tenant: ctx.tenant,
    actorUserId: ctx.userId,
    parsed: parsed.data,
  });

  if (!admitted.ok) {
    return admitted.state;
  }

  revalidateAdmissionsPaths(ctx.tenant.slug, admitted.studentId);
  return {
    success: true,
    createdId: admitted.studentId,
    createdCode: admitted.admissionNo,
    message: admitted.matchedExistingFamily
      ? `Admitted ${parsed.data.studentName} (${admitted.admissionNo}) and auto-linked to household ${admitted.familyCode} as Sibling #${admitted.siblingOrder}.`
      : `Admitted ${parsed.data.studentName} (${admitted.admissionNo}) under household ${admitted.familyCode}.`,
  };
}

export async function updateStudentAction(
  slug: string,
  _prev: AdmissionsActionState,
  formData: FormData
): Promise<AdmissionsActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/students",
  });

  const parsed = UpdateStudentSchema.safeParse({
    studentId: formData.get("studentId"),
    fullName: formData.get("fullName"),
    dateOfBirth: formData.get("dateOfBirth"),
    gender: formData.get("gender"),
    bFormNo: String(formData.get("bFormNo") ?? "").trim() || undefined,
    classId: formData.get("classId"),
    sectionId: String(formData.get("sectionId") ?? "").trim() || undefined,
    academicYearId:
      String(formData.get("academicYearId") ?? "").trim() || undefined,
    shift: formData.get("shift"),
    rollNo: String(formData.get("rollNo") ?? "").trim() || undefined,
    status: formData.get("status"),
    bloodGroup: String(formData.get("bloodGroup") ?? "").trim() || undefined,
    medicalNotes:
      String(formData.get("medicalNotes") ?? "").trim() || undefined,
    address: String(formData.get("address") ?? "").trim() || undefined,
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const supabase = await createSupabaseServerClient();
  const { data: existing } = await supabase
    .from("students")
    .select("id, class_id, section_id, status, full_name")
    .eq("tenant_id", ctx.tenant.id)
    .eq("id", parsed.data.studentId)
    .maybeSingle();

  const prevStudent = existing as Pick<
    Student,
    "id" | "class_id" | "section_id" | "status" | "full_name"
  > | null;

  if (!prevStudent) {
    return { error: "Student record not found." };
  }

  if (parsed.data.sectionId) {
    const { data: sec } = await supabase
      .from("sections")
      .select("id, class_id")
      .eq("tenant_id", ctx.tenant.id)
      .eq("id", parsed.data.sectionId)
      .maybeSingle();

    if (!sec || sec.class_id !== parsed.data.classId) {
      return {
        error: "Selected section does not belong to the chosen class.",
        fieldErrors: { sectionId: ["Pick a section belonging to this class."] },
      };
    }
  }

  const bFormNo = parsed.data.bFormNo ? normalizeCnic(parsed.data.bFormNo) : null;

  const { error } = await supabase
    .from("students")
    .update({
      full_name: parsed.data.fullName,
      date_of_birth: parsed.data.dateOfBirth,
      gender: parsed.data.gender,
      b_form_no: bFormNo,
      class_id: parsed.data.classId,
      section_id: parsed.data.sectionId || null,
      academic_year_id: parsed.data.academicYearId || null,
      shift: parsed.data.shift,
      roll_no: parsed.data.rollNo || null,
      status: parsed.data.status,
      blood_group: parsed.data.bloodGroup || null,
      medical_notes: parsed.data.medicalNotes || null,
      address: parsed.data.address || null,
    })
    .eq("id", prevStudent.id)
    .eq("tenant_id", ctx.tenant.id);

  if (error) {
    return { error: error.message };
  }

  const classOrSectionChanged =
    prevStudent.class_id !== parsed.data.classId ||
    (prevStudent.section_id ?? null) !== (parsed.data.sectionId || null);
  const statusChanged = prevStudent.status !== parsed.data.status;

  if (classOrSectionChanged || statusChanged) {
    const eventType: LifecycleEventType =
      parsed.data.status === "left" || parsed.data.status === "expelled"
        ? "left"
        : "transferred";
    await supabase.from("student_lifecycle_events").insert({
      tenant_id: ctx.tenant.id,
      student_id: prevStudent.id,
      event_type: eventType,
      from_class_id: prevStudent.class_id,
      to_class_id: parsed.data.classId,
      from_section_id: prevStudent.section_id,
      to_section_id: parsed.data.sectionId || null,
      academic_year_id: parsed.data.academicYearId || null,
      description: `Student profile updated (${statusChanged ? `status -> ${parsed.data.status}` : "class/section assignment updated"}).`,
      performed_by: ctx.userId,
    });
  }

  await supabase.from("audit_logs").insert({
    tenant_id: ctx.tenant.id,
    actor_user_id: ctx.userId,
    action: "student.updated",
    entity_type: "student",
    entity_id: prevStudent.id,
    details: { full_name: parsed.data.fullName, status: parsed.data.status },
  });

  revalidateAdmissionsPaths(ctx.tenant.slug, prevStudent.id);
  return {
    success: true,
    message: `Saved updates for ${parsed.data.fullName}.`,
  };
}

export async function updateFamilyKinshipAction(
  slug: string,
  _prev: AdmissionsActionState,
  formData: FormData
): Promise<AdmissionsActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/students",
  });

  const parsed = UpdateFamilyKinshipSchema.safeParse({
    familyId: formData.get("familyId"),
    fatherName: formData.get("fatherName"),
    fatherPhone: formData.get("fatherPhone"),
    motherName: String(formData.get("motherName") ?? "").trim() || undefined,
    motherPhone: String(formData.get("motherPhone") ?? "").trim() || undefined,
    guardianName:
      String(formData.get("guardianName") ?? "").trim() || undefined,
    guardianPhone:
      String(formData.get("guardianPhone") ?? "").trim() || undefined,
    email: String(formData.get("email") ?? "").trim() || undefined,
    address: String(formData.get("address") ?? "").trim() || undefined,
    city: String(formData.get("city") ?? "").trim() || undefined,
    siblingDiscountPercent: formData.get("siblingDiscountPercent") ?? 0,
    createParentLogin: formData.get("createParentLogin") === "on",
    parentEmail: String(formData.get("parentEmail") ?? "").trim() || undefined,
    parentPassword: String(formData.get("parentPassword") ?? "") || undefined,
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const supabase = await createSupabaseServerClient();
  const { data: fam } = await supabase
    .from("families")
    .select("id, family_code, father_cnic, parent_user_id")
    .eq("tenant_id", ctx.tenant.id)
    .eq("id", parsed.data.familyId)
    .maybeSingle();

  const existingFamily = fam as Pick<
    Family,
    "id" | "family_code" | "father_cnic" | "parent_user_id"
  > | null;

  if (!existingFamily) {
    return { error: "Household record not found." };
  }

  const fatherPhone =
    normalizePkPhone(parsed.data.fatherPhone) ?? parsed.data.fatherPhone;
  const motherPhone = parsed.data.motherPhone
    ? (normalizePkPhone(parsed.data.motherPhone) ?? parsed.data.motherPhone)
    : null;
  const guardianPhone = parsed.data.guardianPhone
    ? (normalizePkPhone(parsed.data.guardianPhone) ?? parsed.data.guardianPhone)
    : null;

  let parentUserId = existingFamily.parent_user_id;

  if (
    parsed.data.createParentLogin &&
    parsed.data.parentEmail &&
    !existingFamily.parent_user_id
  ) {
    const prov = await provisionParentPortalUser({
      supabase,
      tenant: ctx.tenant,
      actorUserId: ctx.userId,
      email: parsed.data.parentEmail,
      password: parsed.data.parentPassword,
      fullName: parsed.data.fatherName,
      phone: fatherPhone,
      cnic: existingFamily.father_cnic,
    });
    if (!prov.ok) {
      return prov.state;
    }
    parentUserId = prov.userId;
  }

  const { error } = await supabase
    .from("families")
    .update({
      father_name: parsed.data.fatherName,
      father_phone: fatherPhone,
      mother_name: parsed.data.motherName || null,
      mother_phone: motherPhone,
      guardian_name: parsed.data.guardianName || null,
      guardian_phone: guardianPhone,
      email:
        parsed.data.email ||
        (parsed.data.createParentLogin
          ? parsed.data.parentEmail?.toLowerCase() || null
          : null),
      address: parsed.data.address || null,
      city: parsed.data.city || null,
      sibling_discount_percent: parsed.data.siblingDiscountPercent,
      parent_user_id: parentUserId,
    })
    .eq("id", existingFamily.id)
    .eq("tenant_id", ctx.tenant.id);

  if (error) {
    return { error: error.message };
  }

  await supabase.from("audit_logs").insert({
    tenant_id: ctx.tenant.id,
    actor_user_id: ctx.userId,
    action: "family.kinship.updated",
    entity_type: "family",
    entity_id: existingFamily.id,
    details: {
      family_code: existingFamily.family_code,
      sibling_discount_percent: parsed.data.siblingDiscountPercent,
      parent_linked: Boolean(parentUserId),
    },
  });

  revalidateAdmissionsPaths(ctx.tenant.slug);
  return {
    success: true,
    message: `Updated household ${existingFamily.family_code} (${parsed.data.siblingDiscountPercent}% sibling discount).`,
  };
}

export async function linkStudentToFamilyByCnicAction(
  slug: string,
  _prev: AdmissionsActionState,
  formData: FormData
): Promise<AdmissionsActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/students",
  });

  const parsed = LinkStudentToFamilyByCnicSchema.safeParse({
    studentId: formData.get("studentId"),
    fatherCnic: formData.get("fatherCnic"),
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const supabase = await createSupabaseServerClient();
  const normalizedCnic = normalizeCnic(parsed.data.fatherCnic);

  const [studentRes, targetFamRes] = await Promise.all([
    supabase
      .from("students")
      .select("id, family_id, full_name, admission_no")
      .eq("tenant_id", ctx.tenant.id)
      .eq("id", parsed.data.studentId)
      .maybeSingle(),
    supabase
      .from("families")
      .select("id, family_code, father_name")
      .eq("tenant_id", ctx.tenant.id)
      .eq("father_cnic", normalizedCnic)
      .maybeSingle(),
  ]);

  const student = studentRes.data as Pick<
    Student,
    "id" | "family_id" | "full_name" | "admission_no"
  > | null;
  const targetFamily = targetFamRes.data as Pick<
    Family,
    "id" | "family_code" | "father_name"
  > | null;

  if (!student) {
    return { error: "Student record not found." };
  }
  if (!targetFamily) {
    return {
      error: `No household exists yet with Father CNIC ${normalizedCnic}.`,
      fieldErrors: {
        fatherCnic: ["No matching household CNIC found in this school."],
      },
    };
  }
  if (student.family_id === targetFamily.id) {
    return {
      success: true,
      message: `${student.full_name} is already linked to household ${targetFamily.family_code}.`,
    };
  }

  const previousFamilyId = student.family_id;

  const { error } = await supabase
    .from("students")
    .update({ family_id: targetFamily.id })
    .eq("id", student.id)
    .eq("tenant_id", ctx.tenant.id);

  if (error) {
    return { error: error.message };
  }

  await Promise.all([
    recalculateFamilySiblingOrders(supabase, ctx.tenant.id, targetFamily.id),
    recalculateFamilySiblingOrders(supabase, ctx.tenant.id, previousFamilyId),
  ]);

  await supabase.from("student_lifecycle_events").insert({
    tenant_id: ctx.tenant.id,
    student_id: student.id,
    event_type: "transferred",
    description: `Linked student to household ${targetFamily.family_code} (${targetFamily.father_name}, CNIC ${normalizedCnic}).`,
    performed_by: ctx.userId,
  });

  revalidateAdmissionsPaths(ctx.tenant.slug, student.id);
  return {
    success: true,
    message: `Linked ${student.full_name} (${student.admission_no}) to household ${targetFamily.family_code}.`,
  };
}

export async function bulkPromoteStudentsAction(
  slug: string,
  _prev: AdmissionsActionState,
  formData: FormData
): Promise<AdmissionsActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/students/promote",
  });

  const selectedIds = formData.getAll("studentIds").map((v) => String(v));
  const parsed = BulkPromoteStudentsSchema.safeParse({
    fromClassId: formData.get("fromClassId"),
    fromSectionId:
      String(formData.get("fromSectionId") ?? "").trim() || undefined,
    targetMode: formData.get("targetMode") || "promote",
    toClassId: String(formData.get("toClassId") ?? "").trim() || undefined,
    toSectionId: String(formData.get("toSectionId") ?? "").trim() || undefined,
    toAcademicYearId:
      String(formData.get("toAcademicYearId") ?? "").trim() || undefined,
    toShift: formData.get("toShift") || "morning",
    remarks: String(formData.get("remarks") ?? "").trim() || undefined,
    studentIds: selectedIds,
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const supabase = await createSupabaseServerClient();

  const { data: sourceStudents } = await supabase
    .from("students")
    .select("id, full_name, class_id, section_id, academic_year_id")
    .eq("tenant_id", ctx.tenant.id)
    .eq("class_id", parsed.data.fromClassId)
    .in("id", parsed.data.studentIds);

  const selectedList =
    (sourceStudents as Array<
      Pick<Student, "id" | "full_name" | "class_id" | "section_id" | "academic_year_id">
    > | null) ?? [];

  if (selectedList.length === 0) {
    return { error: "None of the selected students match the source class." };
  }

  if (parsed.data.targetMode === "graduate") {
    const ids = selectedList.map((s) => s.id);
    const { error: gradErr } = await supabase
      .from("students")
      .update({ status: "graduated" })
      .eq("tenant_id", ctx.tenant.id)
      .in("id", ids);

    if (gradErr) {
      return { error: gradErr.message };
    }

    await supabase.from("student_lifecycle_events").insert(
      selectedList.map((st) => ({
        tenant_id: ctx.tenant.id,
        student_id: st.id,
        event_type: "promoted" as const,
        from_class_id: st.class_id,
        to_class_id: null,
        from_section_id: st.section_id,
        to_section_id: null,
        academic_year_id: parsed.data.toAcademicYearId || st.academic_year_id,
        description:
          parsed.data.remarks || "Completed final campus year and marked Graduated.",
        metadata: { graduated: true },
        performed_by: ctx.userId,
      }))
    );

    await supabase.from("audit_logs").insert({
      tenant_id: ctx.tenant.id,
      actor_user_id: ctx.userId,
      action: "students.bulk_graduated",
      entity_type: "student",
      details: { count: selectedList.length, from_class_id: parsed.data.fromClassId },
    });

    revalidateAdmissionsPaths(ctx.tenant.slug);
    return {
      success: true,
      message: `Marked ${selectedList.length} student(s) as Graduated and recorded lifecycle events.`,
    };
  }

  // Promote mode
  const toClassId = parsed.data.toClassId!;
  const { data: destClass } = await supabase
    .from("classes")
    .select("id, name")
    .eq("tenant_id", ctx.tenant.id)
    .eq("id", toClassId)
    .maybeSingle();

  if (!destClass) {
    return {
      error: "Destination class not found.",
      fieldErrors: { toClassId: ["Select a valid destination class."] },
    };
  }

  if (parsed.data.toSectionId) {
    const { data: destSec } = await supabase
      .from("sections")
      .select("id, class_id")
      .eq("tenant_id", ctx.tenant.id)
      .eq("id", parsed.data.toSectionId)
      .maybeSingle();

    if (!destSec || destSec.class_id !== toClassId) {
      return {
        error: "Destination section does not belong to the chosen class.",
        fieldErrors: { toSectionId: ["Choose a section inside the destination class."] },
      };
    }
  }

  const ids = selectedList.map((s) => s.id);
  const { error: promoteErr } = await supabase
    .from("students")
    .update({
      class_id: toClassId,
      section_id: parsed.data.toSectionId || null,
      shift: parsed.data.toShift,
      ...(parsed.data.toAcademicYearId
        ? { academic_year_id: parsed.data.toAcademicYearId }
        : {}),
      status: "active",
    })
    .eq("tenant_id", ctx.tenant.id)
    .in("id", ids);

  if (promoteErr) {
    return { error: promoteErr.message };
  }

  await supabase.from("student_lifecycle_events").insert(
    selectedList.map((st) => ({
      tenant_id: ctx.tenant.id,
      student_id: st.id,
      event_type: "promoted" as const,
      from_class_id: st.class_id,
      to_class_id: toClassId,
      from_section_id: st.section_id,
      to_section_id: parsed.data.toSectionId || null,
      academic_year_id: parsed.data.toAcademicYearId || st.academic_year_id,
      description:
        parsed.data.remarks || `Promoted to ${destClass.name} (${parsed.data.toShift} shift).`,
      metadata: {
        to_class_name: destClass.name,
        to_shift: parsed.data.toShift,
      },
      performed_by: ctx.userId,
    }))
  );

  await supabase.from("audit_logs").insert({
    tenant_id: ctx.tenant.id,
    actor_user_id: ctx.userId,
    action: "students.bulk_promoted",
    entity_type: "student",
    details: {
      count: selectedList.length,
      from_class_id: parsed.data.fromClassId,
      to_class_id: toClassId,
      to_class_name: destClass.name,
    },
  });

  revalidateAdmissionsPaths(ctx.tenant.slug);
  return {
    success: true,
    message: `Promoted ${selectedList.length} student(s) to ${destClass.name} and logged history.`,
  };
}

export async function addLifecycleEventAction(
  slug: string,
  _prev: AdmissionsActionState,
  formData: FormData
): Promise<AdmissionsActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/students",
  });

  const parsed = AddLifecycleEventSchema.safeParse({
    studentId: formData.get("studentId"),
    eventType: formData.get("eventType"),
    description: formData.get("description"),
    markStudentLeft: formData.get("markStudentLeft") === "on",
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const supabase = await createSupabaseServerClient();
  const { data: student } = await supabase
    .from("students")
    .select("id, class_id, section_id, academic_year_id, full_name")
    .eq("tenant_id", ctx.tenant.id)
    .eq("id", parsed.data.studentId)
    .maybeSingle();

  if (!student) {
    return { error: "Student record not found." };
  }

  const { error: insertErr } = await supabase
    .from("student_lifecycle_events")
    .insert({
      tenant_id: ctx.tenant.id,
      student_id: student.id,
      event_type: parsed.data.eventType,
      from_class_id: student.class_id,
      from_section_id: student.section_id,
      academic_year_id: student.academic_year_id,
      description: parsed.data.description,
      performed_by: ctx.userId,
    });

  if (insertErr) {
    return { error: insertErr.message };
  }

  if (parsed.data.markStudentLeft || parsed.data.eventType === "left") {
    await supabase
      .from("students")
      .update({ status: "left" })
      .eq("id", student.id)
      .eq("tenant_id", ctx.tenant.id);
  }

  revalidateAdmissionsPaths(ctx.tenant.slug, student.id);
  return {
    success: true,
    message: `Recorded lifecycle event for ${student.full_name}.`,
  };
}

export async function issueCertificateAction(
  slug: string,
  _prev: AdmissionsActionState,
  formData: FormData
): Promise<AdmissionsActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/certificates",
  });

  const parsed = IssueCertificateSchema.safeParse({
    studentId: formData.get("studentId"),
    certificateType: formData.get("certificateType"),
    issueDate: String(formData.get("issueDate") ?? "").trim() || undefined,
    lastClassName:
      String(formData.get("lastClassName") ?? "").trim() || undefined,
    conductRating:
      String(formData.get("conductRating") ?? "").trim() || "Good",
    remarks: String(formData.get("remarks") ?? "").trim() || undefined,
    markStudentLeft: formData.get("markStudentLeft") === "on",
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const supabase = await createSupabaseServerClient();
  const { data: student } = await supabase
    .from("students")
    .select("id, full_name, class_id, section_id, academic_year_id")
    .eq("tenant_id", ctx.tenant.id)
    .eq("id", parsed.data.studentId)
    .maybeSingle();

  if (!student) {
    return { error: "Selected student not found in this school." };
  }

  let lastClassName = parsed.data.lastClassName || null;
  if (!lastClassName) {
    const { data: cls } = await supabase
      .from("classes")
      .select("name")
      .eq("tenant_id", ctx.tenant.id)
      .eq("id", student.class_id)
      .maybeSingle();
    lastClassName = (cls?.name as string | undefined) ?? null;
  }

  const certificateNo = await generateNextTenantCode(
    supabase,
    "student_certificates",
    "certificate_no",
    ctx.tenant.id,
    CERTIFICATE_PREFIX[parsed.data.certificateType]
  );

  const issueDate =
    parsed.data.issueDate || new Date().toISOString().slice(0, 10);
  const verificationToken = randomUUID().replace(/-/g, "");

  const { data: insertedCert, error } = await supabase
    .from("student_certificates")
    .insert({
      tenant_id: ctx.tenant.id,
      student_id: student.id,
      certificate_type: parsed.data.certificateType,
      certificate_no: certificateNo,
      verification_token: verificationToken,
      issue_date: issueDate,
      last_class_name: lastClassName,
      conduct_rating: parsed.data.conductRating || "Good",
      remarks: parsed.data.remarks || null,
      issued_by: ctx.userId,
    })
    .select("id")
    .single();

  if (error || !insertedCert) {
    return {
      error:
        error && isUniqueViolation(error)
          ? `Certificate number ${certificateNo} collided; please submit again.`
          : error?.message || "Failed to issue certificate.",
    };
  }

  await supabase.from("student_lifecycle_events").insert({
    tenant_id: ctx.tenant.id,
    student_id: student.id,
    event_type: CERTIFICATE_EVENT[parsed.data.certificateType],
    from_class_id: student.class_id,
    from_section_id: student.section_id,
    academic_year_id: student.academic_year_id,
    description: `Issued ${CERTIFICATE_TYPE_LABELS[parsed.data.certificateType]} (${certificateNo}).`,
    metadata: {
      certificate_id: insertedCert.id,
      certificate_no: certificateNo,
      verification_token: verificationToken,
    },
    performed_by: ctx.userId,
  });

  if (parsed.data.certificateType === "slc" && parsed.data.markStudentLeft) {
    await supabase
      .from("students")
      .update({ status: "left" })
      .eq("id", student.id)
      .eq("tenant_id", ctx.tenant.id);
  }

  await supabase.from("audit_logs").insert({
    tenant_id: ctx.tenant.id,
    actor_user_id: ctx.userId,
    action: "certificate.issued",
    entity_type: "student_certificate",
    entity_id: insertedCert.id,
    details: {
      certificate_no: certificateNo,
      certificate_type: parsed.data.certificateType,
      student_id: student.id,
    },
  });

  revalidateAdmissionsPaths(ctx.tenant.slug, student.id);
  return {
    success: true,
    createdId: insertedCert.id as string,
    createdCode: certificateNo,
    message: `Issued ${CERTIFICATE_TYPE_LABELS[parsed.data.certificateType]} ${certificateNo} with live QR verification.`,
  };
}

export async function revokeCertificateAction(
  slug: string,
  certificateId: string
): Promise<AdmissionsActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/certificates",
  });

  if (!z.uuid().safeParse(certificateId).success) {
    return { error: "Invalid certificate identifier." };
  }

  const supabase = await createSupabaseServerClient();
  const { data: cert } = await supabase
    .from("student_certificates")
    .select("id, student_id, certificate_no, revoked_at")
    .eq("tenant_id", ctx.tenant.id)
    .eq("id", certificateId)
    .maybeSingle();

  if (!cert) {
    return { error: "Certificate not found." };
  }
  if (cert.revoked_at) {
    return { error: `Certificate ${cert.certificate_no} is already revoked.` };
  }

  const { error } = await supabase
    .from("student_certificates")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", cert.id)
    .eq("tenant_id", ctx.tenant.id);

  if (error) {
    return { error: error.message };
  }

  await supabase.from("audit_logs").insert({
    tenant_id: ctx.tenant.id,
    actor_user_id: ctx.userId,
    action: "certificate.revoked",
    entity_type: "student_certificate",
    entity_id: cert.id,
    details: { certificate_no: cert.certificate_no },
  });

  revalidateAdmissionsPaths(ctx.tenant.slug, cert.student_id as string);
  return {
    success: true,
    message: `Revoked certificate ${cert.certificate_no}. Public QR scanners will now show Revoked status.`,
  };
}

