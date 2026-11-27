"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import {
  extractHighestSequenceNumber,
  formatSequentialCode,
} from "@/lib/admissions/schemas";
import { requireTenantSession } from "@/lib/auth/dal";
import {
  autoDispatchInsertedLogsIfEnabled,
  loadTenantTemplateMap,
  loadTenantWhatsAppRuntimeConfig,
  resolveRenderedTemplate,
  shouldAutoDispatchWhatsApp,
} from "@/lib/comms/templates-server";
import { hasServiceRoleEnv } from "@/lib/env";
import {
  buildChallanBarcodeValue,
  CollectCashPaymentSchema,
  computeChallanDueDate,
  computeVoucherAmounts,
  DEFAULT_PAKISTANI_FEE_HEADS,
  FeeHeadSchema,
  FeeStructureSchema,
  formatBillingMonthLabel,
  GenerateMonthlyChallansSchema,
  PAYMENT_METHOD_LABELS,
  resolveVoucherStatus,
  ReviewPendingPaymentSchema,
  SaveGatewayConfigSchema,
  StudentScholarshipSchema,
  SubmitParentPaymentProofSchema,
  VoucherAdjustmentSchema,
} from "@/lib/fees/schemas";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "@/lib/supabase/server";
import type {
  Family,
  FeeFrequency,
  FeeHead,
  FeePayment,
  FeeStructure,
  FeeVoucher,
  NotificationLog,
  Student,
  StudentScholarship,
} from "@/types/database";

export interface FeesActionState {
  success?: boolean;
  message?: string;
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  createdId?: string;
  createdCode?: string;
}

function revalidateFeePaths(slug: string) {
  const base = `/tenant/${slug}`;
  revalidatePath(base, "layout");
  revalidatePath(`${base}/admin`);
  revalidatePath(`${base}/accountant`);
  revalidatePath(`${base}/accountant/challans`);
  revalidatePath(`${base}/accountant/structures`);
  revalidatePath(`${base}/parent`);
}

function failValidation(error: z.ZodError): FeesActionState {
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

async function getNextYearSequence(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  table: "fee_vouchers" | "fee_payments",
  column: "challan_no" | "receipt_no",
  tenantId: string,
  prefix: string
): Promise<{ year: number; highest: number }> {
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

  return {
    year,
    highest: extractHighestSequenceNumber(codes, prefixWithYear),
  };
}

export async function seedDefaultFeeHeadsAction(
  slug: string
): Promise<FeesActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["accountant", "school_admin"],
    nextPath: "/accountant/structures",
  });

  const supabase = await createSupabaseServerClient();
  const { data: existing } = await supabase
    .from("fee_heads")
    .select("name")
    .eq("tenant_id", ctx.tenant.id);

  const existingNames = new Set(
    ((existing as Array<{ name: string }> | null) ?? []).map((h) =>
      h.name.trim().toLowerCase()
    )
  );

  const toInsert = DEFAULT_PAKISTANI_FEE_HEADS.filter(
    (item) => !existingNames.has(item.name.trim().toLowerCase())
  ).map((item) => ({
    tenant_id: ctx.tenant.id,
    name: item.name,
    frequency: item.frequency,
    is_refundable: item.isRefundable,
    is_active: true,
  }));

  if (toInsert.length === 0) {
    return {
      success: true,
      message: "All default Pakistani fee heads are already configured.",
    };
  }

  const { error } = await supabase.from("fee_heads").insert(toInsert);
  if (error) {
    return { error: error.message };
  }

  revalidateFeePaths(ctx.tenant.slug);
  return {
    success: true,
    message: `Added ${toInsert.length} default fee head(s).`,
  };
}

export async function upsertFeeHeadAction(
  slug: string,
  _prev: FeesActionState,
  formData: FormData
): Promise<FeesActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["accountant", "school_admin"],
    nextPath: "/accountant/structures",
  });

  const parsed = FeeHeadSchema.safeParse({
    headId: String(formData.get("headId") ?? "").trim() || undefined,
    name: formData.get("name"),
    frequency: formData.get("frequency"),
    isRefundable: formData.get("isRefundable") === "on",
    isActive: formData.get("isActive") !== "off",
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const supabase = await createSupabaseServerClient();
  if (parsed.data.headId) {
    const { error } = await supabase
      .from("fee_heads")
      .update({
        name: parsed.data.name,
        frequency: parsed.data.frequency,
        is_refundable: parsed.data.isRefundable,
        is_active: parsed.data.isActive,
      })
      .eq("id", parsed.data.headId)
      .eq("tenant_id", ctx.tenant.id);

    if (error) {
      return {
        error: isUniqueViolation(error)
          ? `Fee head "${parsed.data.name}" already exists.`
          : error.message,
      };
    }

    revalidateFeePaths(ctx.tenant.slug);
    return { success: true, message: `Updated fee head "${parsed.data.name}".` };
  }

  const { error } = await supabase.from("fee_heads").insert({
    tenant_id: ctx.tenant.id,
    name: parsed.data.name,
    frequency: parsed.data.frequency,
    is_refundable: parsed.data.isRefundable,
    is_active: true,
  });

  if (error) {
    return {
      error: isUniqueViolation(error)
        ? `Fee head "${parsed.data.name}" already exists.`
        : error.message,
    };
  }

  revalidateFeePaths(ctx.tenant.slug);
  return { success: true, message: `Created fee head "${parsed.data.name}".` };
}

export async function upsertFeeStructureAction(
  slug: string,
  _prev: FeesActionState,
  formData: FormData
): Promise<FeesActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["accountant", "school_admin"],
    nextPath: "/accountant/structures",
  });

  const parsed = FeeStructureSchema.safeParse({
    academicYearId: formData.get("academicYearId"),
    classId: formData.get("classId"),
    feeHeadId: formData.get("feeHeadId"),
    amountPkr: formData.get("amountPkr"),
    dueDayOfMonth: formData.get("dueDayOfMonth") || 10,
    lateFeePkr: formData.get("lateFeePkr") || 0,
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const supabase = await createSupabaseServerClient();
  const [yrRes, clsRes, headRes] = await Promise.all([
    supabase
      .from("academic_years")
      .select("id")
      .eq("tenant_id", ctx.tenant.id)
      .eq("id", parsed.data.academicYearId)
      .maybeSingle(),
    supabase
      .from("classes")
      .select("id, name")
      .eq("tenant_id", ctx.tenant.id)
      .eq("id", parsed.data.classId)
      .maybeSingle(),
    supabase
      .from("fee_heads")
      .select("id, name")
      .eq("tenant_id", ctx.tenant.id)
      .eq("id", parsed.data.feeHeadId)
      .maybeSingle(),
  ]);

  if (!yrRes.data || !clsRes.data || !headRes.data) {
    return { error: "Selected academic year, class, or fee head does not belong to this school." };
  }

  const { error } = await supabase.from("fee_structures").upsert(
    {
      tenant_id: ctx.tenant.id,
      academic_year_id: parsed.data.academicYearId,
      class_id: parsed.data.classId,
      fee_head_id: parsed.data.feeHeadId,
      amount_pkr: parsed.data.amountPkr,
      due_day_of_month: parsed.data.dueDayOfMonth,
      late_fee_pkr: parsed.data.lateFeePkr,
      is_active: true,
    },
    { onConflict: "tenant_id,academic_year_id,class_id,fee_head_id" }
  );

  if (error) {
    return { error: error.message };
  }

  revalidateFeePaths(ctx.tenant.slug);
  return {
    success: true,
    message: `Saved ${headRes.data.name} (PKR ${parsed.data.amountPkr.toLocaleString()}) for ${clsRes.data.name}.`,
  };
}

export async function deleteFeeStructureAction(
  slug: string,
  structureId: string
): Promise<FeesActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["accountant", "school_admin"],
    nextPath: "/accountant/structures",
  });

  if (!z.uuid().safeParse(structureId).success) {
    return { error: "Invalid fee structure ID." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("fee_structures")
    .delete()
    .eq("id", structureId)
    .eq("tenant_id", ctx.tenant.id);

  if (error) {
    return { error: error.message };
  }

  revalidateFeePaths(ctx.tenant.slug);
  return { success: true, message: "Removed fee structure rule." };
}

export async function upsertStudentScholarshipAction(
  slug: string,
  _prev: FeesActionState,
  formData: FormData
): Promise<FeesActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["accountant", "school_admin"],
    nextPath: "/accountant/structures",
  });

  const parsed = StudentScholarshipSchema.safeParse({
    studentId: formData.get("studentId"),
    title: formData.get("title"),
    discountMode: formData.get("discountMode"),
    discountValue: formData.get("discountValue"),
    appliesToFeeHeadId:
      String(formData.get("appliesToFeeHeadId") ?? "").trim() || undefined,
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const supabase = await createSupabaseServerClient();
  const { data: student } = await supabase
    .from("students")
    .select("id, full_name")
    .eq("tenant_id", ctx.tenant.id)
    .eq("id", parsed.data.studentId)
    .maybeSingle();

  if (!student) {
    return { error: "Selected student not found in this school." };
  }

  const { error } = await supabase.from("student_scholarships").insert({
    tenant_id: ctx.tenant.id,
    student_id: student.id,
    title: parsed.data.title,
    discount_mode: parsed.data.discountMode,
    discount_value: parsed.data.discountValue,
    applies_to_fee_head_id: parsed.data.appliesToFeeHeadId || null,
    is_active: true,
  });

  if (error) {
    return { error: error.message };
  }

  await supabase.from("audit_logs").insert({
    tenant_id: ctx.tenant.id,
    actor_user_id: ctx.userId,
    action: "fee.scholarship.assigned",
    entity_type: "student_scholarship",
    details: {
      student_id: student.id,
      title: parsed.data.title,
      discount_mode: parsed.data.discountMode,
      discount_value: parsed.data.discountValue,
    },
  });

  revalidateFeePaths(ctx.tenant.slug);
  return {
    success: true,
    message: `Assigned "${parsed.data.title}" to ${student.full_name}.`,
  };
}

export async function toggleStudentScholarshipAction(
  slug: string,
  scholarshipId: string,
  nextActive: boolean
): Promise<FeesActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["accountant", "school_admin"],
    nextPath: "/accountant/structures",
  });

  if (!z.uuid().safeParse(scholarshipId).success) {
    return { error: "Invalid scholarship ID." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("student_scholarships")
    .update({ is_active: nextActive })
    .eq("id", scholarshipId)
    .eq("tenant_id", ctx.tenant.id);

  if (error) {
    return { error: error.message };
  }

  revalidateFeePaths(ctx.tenant.slug);
  return {
    success: true,
    message: nextActive ? "Scholarship activated." : "Scholarship paused.",
  };
}

export async function generateMonthlyChallansAction(
  slug: string,
  _prev: FeesActionState,
  formData: FormData
): Promise<FeesActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["accountant", "school_admin"],
    nextPath: "/accountant/challans",
  });

  const frequencies = formData
    .getAll("includeFrequencies")
    .map((v) => String(v))
    .filter(
      (v): v is FeeFrequency =>
        v === "monthly" || v === "annual" || v === "one_time" || v === "exam"
    );

  const parsed = GenerateMonthlyChallansSchema.safeParse({
    academicYearId: formData.get("academicYearId"),
    billingMonth: formData.get("billingMonth"),
    scope: formData.get("scope") || "all",
    classId: String(formData.get("classId") ?? "").trim() || undefined,
    studentId: String(formData.get("studentId") ?? "").trim() || undefined,
    includeFrequencies: frequencies,
    dueDateOverride:
      String(formData.get("dueDateOverride") ?? "").trim() || undefined,
    carryForwardArrears: formData.get("carryForwardArrears") === "on",
    notes: String(formData.get("notes") ?? "").trim() || undefined,
    notifyChannel:
      (String(formData.get("notifyChannel") ?? "auto") as
        | "auto"
        | "none"
        | "sms"
        | "whatsapp") || "auto",
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const supabase = await createSupabaseServerClient();
  const billingMonthDate = `${parsed.data.billingMonth}-01`;
  const billingCompact = parsed.data.billingMonth.replace("-", "");
  const issueDate = new Date().toISOString().slice(0, 10);

  let studentsQuery = supabase
    .from("students")
    .select("id, full_name, family_id, class_id, admission_no")
    .eq("tenant_id", ctx.tenant.id)
    .eq("status", "active");

  if (parsed.data.scope === "class" && parsed.data.classId) {
    studentsQuery = studentsQuery.eq("class_id", parsed.data.classId);
  } else if (parsed.data.scope === "student" && parsed.data.studentId) {
    studentsQuery = studentsQuery.eq("id", parsed.data.studentId);
  }

  const [
    studentsRes,
    familiesRes,
    headsRes,
    structuresRes,
    scholarshipsRes,
    existingVouchersRes,
    seqState,
  ] = await Promise.all([
    studentsQuery,
    supabase
      .from("families")
      .select("id, father_name, father_phone, sibling_discount_percent")
      .eq("tenant_id", ctx.tenant.id),
    supabase
      .from("fee_heads")
      .select("id, name, frequency")
      .eq("tenant_id", ctx.tenant.id)
      .eq("is_active", true),
    supabase
      .from("fee_structures")
      .select("*")
      .eq("tenant_id", ctx.tenant.id)
      .eq("academic_year_id", parsed.data.academicYearId)
      .eq("is_active", true),
    supabase
      .from("student_scholarships")
      .select("*")
      .eq("tenant_id", ctx.tenant.id)
      .eq("is_active", true),
    supabase
      .from("fee_vouchers")
      .select(
        "id, student_id, challan_no, billing_month, total_payable_pkr, paid_amount_pkr, status"
      )
      .eq("tenant_id", ctx.tenant.id)
      .neq("status", "cancelled"),
    getNextYearSequence(supabase, "fee_vouchers", "challan_no", ctx.tenant.id, "CHL"),
  ]);

  const targetStudents =
    (studentsRes.data as Array<
      Pick<Student, "id" | "full_name" | "family_id" | "class_id" | "admission_no">
    > | null) ?? [];

  if (targetStudents.length === 0) {
    return { error: "No active students match your selected generation scope." };
  }

  const heads = (headsRes.data as Array<Pick<FeeHead, "id" | "name" | "frequency">> | null) ?? [];
  const allowedHeadIds = new Set(
    heads
      .filter((h) => parsed.data.includeFrequencies.includes(h.frequency))
      .map((h) => h.id)
  );
  const headNameMap = new Map(heads.map((h) => [h.id, h.name]));

  const structures = ((structuresRes.data as FeeStructure[] | null) ?? []).filter(
    (st) => allowedHeadIds.has(st.fee_head_id)
  );
  const structuresByClass = new Map<string, FeeStructure[]>();
  for (const st of structures) {
    const arr = structuresByClass.get(st.class_id) ?? [];
    arr.push(st);
    structuresByClass.set(st.class_id, arr);
  }

  const familiesList =
    (familiesRes.data as Array<
      Pick<Family, "id" | "father_name" | "father_phone" | "sibling_discount_percent">
    > | null) ?? [];
  const familyInfoMap = new Map(familiesList.map((f) => [f.id, f]));
  const familyDiscountMap = new Map(
    familiesList.map((f) => [f.id, Number(f.sibling_discount_percent)])
  );

  const scholarshipsByStudent = new Map<string, StudentScholarship[]>();
  for (const sch of (scholarshipsRes.data as StudentScholarship[] | null) ?? []) {
    const arr = scholarshipsByStudent.get(sch.student_id) ?? [];
    arr.push(sch);
    scholarshipsByStudent.set(sch.student_id, arr);
  }

  const allExistingVouchers =
    (existingVouchersRes.data as Array<
      Pick<
        FeeVoucher,
        | "id"
        | "student_id"
        | "challan_no"
        | "billing_month"
        | "total_payable_pkr"
        | "paid_amount_pkr"
        | "status"
      >
    > | null) ?? [];

  const alreadyBilledStudentIds = new Set(
    allExistingVouchers
      .filter((v) => v.billing_month === billingMonthDate)
      .map((v) => v.student_id)
  );

  let nextSeq = seqState.highest;
  let createdCount = 0;
  let skippedExistingCount = 0;
  let skippedNoStructureCount = 0;
  let lastCreatedCode: string | undefined;
  const createdVoucherQueueMeta: Array<{
    studentId: string;
    studentName: string;
    familyId: string;
    classId: string;
    challanNo: string;
    dueDate: string;
    amountPkr: number;
  }> = [];

  for (const st of targetStudents) {
    if (alreadyBilledStudentIds.has(st.id)) {
      skippedExistingCount++;
      continue;
    }

    const classRules = structuresByClass.get(st.class_id) ?? [];
    if (classRules.length === 0) {
      skippedNoStructureCount++;
      continue;
    }

    nextSeq += 1;
    const challanNo = formatSequentialCode("CHL", seqState.year, nextSeq);
    const barcodeValue = buildChallanBarcodeValue(
      ctx.tenant.id,
      billingCompact,
      nextSeq
    );

    const items = classRules.map((rule) => ({
      feeHeadId: rule.fee_head_id,
      description: headNameMap.get(rule.fee_head_id) ?? "School Fee",
      amountPkr: Number(rule.amount_pkr),
    }));

    const priorOpenVouchers = parsed.data.carryForwardArrears
      ? allExistingVouchers.filter(
          (v) =>
            v.student_id === st.id &&
            v.billing_month < billingMonthDate &&
            (v.status === "unpaid" ||
              v.status === "partial" ||
              v.status === "overdue") &&
            Number(v.total_payable_pkr) > Number(v.paid_amount_pkr)
        )
      : [];

    const arrearsPkr = priorOpenVouchers.reduce(
      (sum, v) =>
        sum + Math.max(0, Number(v.total_payable_pkr) - Number(v.paid_amount_pkr)),
      0
    );

    const dueDate =
      parsed.data.dueDateOverride ||
      computeChallanDueDate(
        parsed.data.billingMonth,
        classRules[0]?.due_day_of_month ?? 10
      );

    const calc = computeVoucherAmounts({
      items,
      siblingDiscountPercent: familyDiscountMap.get(st.family_id) ?? 0,
      scholarships: scholarshipsByStudent.get(st.id) ?? [],
      arrearsPkr,
    });

    const status = resolveVoucherStatus({
      totalPayablePkr: calc.totalPayablePkr,
      paidAmountPkr: 0,
      dueDate,
      todayIso: issueDate,
    });

    const { data: voucherRow, error: vErr } = await supabase
      .from("fee_vouchers")
      .insert({
        tenant_id: ctx.tenant.id,
        student_id: st.id,
        family_id: st.family_id,
        academic_year_id: parsed.data.academicYearId,
        challan_no: challanNo,
        barcode_value: barcodeValue,
        billing_month: billingMonthDate,
        issue_date: issueDate,
        due_date: dueDate,
        subtotal_pkr: calc.subtotalPkr,
        discount_pkr: calc.discountPkr,
        arrears_pkr: arrearsPkr,
        late_fee_pkr: 0,
        write_off_pkr: 0,
        total_payable_pkr: calc.totalPayablePkr,
        paid_amount_pkr: 0,
        status,
        notes: parsed.data.notes || null,
        created_by: ctx.userId,
      })
      .select("id")
      .single();

    if (vErr || !voucherRow) {
      return {
        error:
          vErr && isUniqueViolation(vErr)
            ? `Challan sequence ${challanNo} collided; please retry.`
            : vErr?.message || "Failed to generate fee challan.",
      };
    }

    const voucherId = voucherRow.id as string;
    await supabase.from("fee_voucher_items").insert(
      items.map((item) => ({
        tenant_id: ctx.tenant.id,
        voucher_id: voucherId,
        fee_head_id: item.feeHeadId,
        description: item.description,
        amount_pkr: item.amountPkr,
      }))
    );

    if (priorOpenVouchers.length > 0) {
      const priorIds = priorOpenVouchers.map((p) => p.id);
      await supabase
        .from("fee_vouchers")
        .update({
          status: "cancelled",
          notes: `Arrears rolled forward into ${challanNo}`,
        })
        .eq("tenant_id", ctx.tenant.id)
        .in("id", priorIds);
    }

    createdCount += 1;
    lastCreatedCode = challanNo;
    if (parsed.data.notifyChannel !== "none") {
      createdVoucherQueueMeta.push({
        studentId: st.id,
        studentName: st.full_name,
        familyId: st.family_id,
        classId: st.class_id,
        challanNo,
        dueDate,
        amountPkr: calc.totalPayablePkr,
      });
    }
  }

  if (createdCount === 0) {
    return {
      error:
        skippedNoStructureCount > 0 && skippedExistingCount === 0
          ? "Selected classes have no active fee structures matching the chosen frequencies. Configure Fee Structures first."
          : `No new challans generated (${skippedExistingCount} already billed for ${formatBillingMonthLabel(billingMonthDate)}, ${skippedNoStructureCount} missing fee structure).`,
    };
  }

  let resolvedNotifyChannel: "none" | "sms" | "whatsapp" =
    parsed.data.notifyChannel === "auto" ? "none" : parsed.data.notifyChannel;
  if (
    parsed.data.notifyChannel === "auto" &&
    createdVoucherQueueMeta.length > 0
  ) {
    const waCfg = await loadTenantWhatsAppRuntimeConfig(ctx.tenant.id);
    if (shouldAutoDispatchWhatsApp(waCfg, "autoOnChallan")) {
      resolvedNotifyChannel = "whatsapp";
    }
  }

  let queuedAlertsCount = 0;
  let autoSentCount = 0;
  if (
    resolvedNotifyChannel !== "none" &&
    createdVoucherQueueMeta.length > 0
  ) {
    const notifyCh = resolvedNotifyChannel;
    const [templateMap, classesRes] = await Promise.all([
      loadTenantTemplateMap(supabase, ctx.tenant.id),
      supabase
        .from("classes")
        .select("id, name")
        .eq("tenant_id", ctx.tenant.id),
    ]);
    const classNameMap = new Map(
      ((classesRes.data ?? []) as Array<{ id: string; name: string }>).map(
        (c) => [c.id, c.name]
      )
    );

    const notifRows = createdVoucherQueueMeta
      .map((meta) => {
        const fam = familyInfoMap.get(meta.familyId);
        if (!fam?.father_phone) return null;
        const resolved = resolveRenderedTemplate({
          templateMap,
          eventType: "fee_challan_generated",
          channel: notifyCh,
          vars: {
            student_name: meta.studentName,
            father_name: fam.father_name,
            class_name: classNameMap.get(meta.classId) ?? "Class",
            amount: Math.round(meta.amountPkr).toLocaleString("en-PK"),
            due_date: meta.dueDate,
            challan_no: meta.challanNo,
            school_name: ctx.tenant.name,
          },
          fallbackBody: `Fee Challan ${meta.challanNo} for ${meta.studentName} amounting to PKR ${Math.round(meta.amountPkr).toLocaleString("en-PK")} generated. Due date: ${meta.dueDate}.`,
        });
        if (resolved.skippedDisabled) return null;
        return {
          tenant_id: ctx.tenant.id,
          event_type: "fee_challan_generated" as const,
          channel: notifyCh,
          recipient_phone: fam.father_phone,
          recipient_name: fam.father_name,
          student_id: meta.studentId,
          rendered_body: resolved.body,
          status: "queued" as const,
          credits_used: 1,
          sent_by: ctx.userId,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (notifRows.length > 0) {
      const { data: insertedLogs, error: nErr } = await supabase
        .from("notification_logs")
        .insert(notifRows)
        .select("*");
      if (!nErr) {
        queuedAlertsCount = notifRows.length;
        const autoRes = await autoDispatchInsertedLogsIfEnabled({
          supabase,
          tenantId: ctx.tenant.id,
          actorUserId: ctx.userId,
          schoolMask: ctx.tenant.short_name || ctx.tenant.name,
          insertedLogs: (insertedLogs as NotificationLog[] | null) ?? [],
          eventKey: "autoOnChallan",
        });
        if (autoRes) {
          autoSentCount = autoRes.sentCount;
        }
      }
    }
  }

  await supabase.from("audit_logs").insert({
    tenant_id: ctx.tenant.id,
    actor_user_id: ctx.userId,
    action: "fee.challans.generated",
    entity_type: "fee_voucher",
    details: {
      billing_month: billingMonthDate,
      created_count: createdCount,
      skipped_existing: skippedExistingCount,
      skipped_no_structure: skippedNoStructureCount,
      queued_alerts: queuedAlertsCount,
      auto_sent: autoSentCount,
    },
  });

  revalidateFeePaths(ctx.tenant.slug);
  return {
    success: true,
    createdCode: lastCreatedCode,
    message: `Generated ${createdCount} barcoded challan(s) for ${formatBillingMonthLabel(billingMonthDate)}${skippedExistingCount > 0 ? ` (${skippedExistingCount} already existed)` : ""}${skippedNoStructureCount > 0 ? ` (${skippedNoStructureCount} skipped without fee rules)` : ""}${autoSentCount > 0 ? ` — auto-sent ${autoSentCount} WhatsApp alert(s)` : queuedAlertsCount > 0 ? ` — queued ${queuedAlertsCount} fee alert(s)` : ""}.`,
  };
}

async function queueAndAutoDispatchFeeReceipt(params: {
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
  tenantId: string;
  tenantName: string;
  schoolShortName: string | null;
  actorUserId: string;
  studentId: string;
  familyId: string;
  challanNo: string;
  receiptNo: string;
  amountPkr: number;
}): Promise<number> {
  const waCfg = await loadTenantWhatsAppRuntimeConfig(params.tenantId);
  if (!shouldAutoDispatchWhatsApp(waCfg, "autoOnReceipt")) {
    return 0;
  }

  const [stRes, famRes, templateMap] = await Promise.all([
    params.supabase
      .from("students")
      .select("id, full_name")
      .eq("tenant_id", params.tenantId)
      .eq("id", params.studentId)
      .maybeSingle(),
    params.supabase
      .from("families")
      .select("id, father_name, father_phone")
      .eq("tenant_id", params.tenantId)
      .eq("id", params.familyId)
      .maybeSingle(),
    loadTenantTemplateMap(params.supabase, params.tenantId),
  ]);

  const student = stRes.data as { id: string; full_name: string } | null;
  const family = famRes.data as {
    id: string;
    father_name: string;
    father_phone: string | null;
  } | null;

  if (!student || !family?.father_phone) {
    return 0;
  }

  const resolved = resolveRenderedTemplate({
    templateMap,
    eventType: "fee_paid_receipt",
    channel: "whatsapp",
    vars: {
      student_name: student.full_name,
      father_name: family.father_name,
      amount: Math.round(params.amountPkr).toLocaleString("en-PK"),
      challan_no: params.challanNo,
      receipt_no: params.receiptNo,
      school_name: params.tenantName,
    },
    fallbackBody: `Thank you! Fee payment of PKR ${Math.round(params.amountPkr).toLocaleString("en-PK")} for ${student.full_name} (${params.receiptNo}) has been received.`,
  });

  if (resolved.skippedDisabled) return 0;

  const { data: insertedLogs, error: insErr } = await params.supabase
    .from("notification_logs")
    .insert({
      tenant_id: params.tenantId,
      event_type: "fee_paid_receipt",
      channel: "whatsapp",
      recipient_phone: family.father_phone,
      recipient_name: family.father_name,
      student_id: student.id,
      rendered_body: resolved.body,
      status: "queued",
      credits_used: 1,
      sent_by: params.actorUserId,
    })
    .select("*");

  if (insErr) return 0;

  const autoRes = await autoDispatchInsertedLogsIfEnabled({
    supabase: params.supabase,
    tenantId: params.tenantId,
    actorUserId: params.actorUserId,
    schoolMask: params.schoolShortName || params.tenantName,
    insertedLogs: (insertedLogs as NotificationLog[] | null) ?? [],
    eventKey: "autoOnReceipt",
  });
  return autoRes?.sentCount ?? 0;
}

export async function applyVoucherAdjustmentAction(
  slug: string,
  _prev: FeesActionState,
  formData: FormData
): Promise<FeesActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["accountant", "school_admin"],
    nextPath: "/accountant/challans",
  });

  const parsed = VoucherAdjustmentSchema.safeParse({
    voucherId: formData.get("voucherId"),
    lateFeePkr: formData.get("lateFeePkr") ?? 0,
    writeOffPkr: formData.get("writeOffPkr") ?? 0,
    dueDate: formData.get("dueDate"),
    notes: String(formData.get("notes") ?? "").trim() || undefined,
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const supabase = await createSupabaseServerClient();
  const { data: voucher } = await supabase
    .from("fee_vouchers")
    .select("*")
    .eq("tenant_id", ctx.tenant.id)
    .eq("id", parsed.data.voucherId)
    .maybeSingle();

  const existing = voucher as FeeVoucher | null;
  if (!existing) {
    return { error: "Fee challan not found." };
  }
  if (existing.status === "cancelled") {
    return { error: "Cannot adjust a cancelled challan." };
  }

  const rawPayable =
    Number(existing.subtotal_pkr) -
    Number(existing.discount_pkr) +
    Number(existing.arrears_pkr) +
    parsed.data.lateFeePkr -
    parsed.data.writeOffPkr;
  const totalPayable = Math.max(Number(existing.paid_amount_pkr), Math.round(rawPayable * 100) / 100);

  const nextStatus = resolveVoucherStatus({
    totalPayablePkr: totalPayable,
    paidAmountPkr: Number(existing.paid_amount_pkr),
    dueDate: parsed.data.dueDate,
    todayIso: new Date().toISOString().slice(0, 10),
  });

  const { error } = await supabase
    .from("fee_vouchers")
    .update({
      late_fee_pkr: parsed.data.lateFeePkr,
      write_off_pkr: parsed.data.writeOffPkr,
      due_date: parsed.data.dueDate,
      total_payable_pkr: totalPayable,
      status: nextStatus,
      notes: parsed.data.notes || null,
    })
    .eq("id", existing.id)
    .eq("tenant_id", ctx.tenant.id);

  if (error) {
    return { error: error.message };
  }

  revalidateFeePaths(ctx.tenant.slug);
  return {
    success: true,
    message: `Updated ${existing.challan_no} (Total Payable PKR ${totalPayable.toLocaleString()}).`,
  };
}

export async function cancelVoucherAction(
  slug: string,
  voucherId: string
): Promise<FeesActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["accountant", "school_admin"],
    nextPath: "/accountant/challans",
  });

  if (!z.uuid().safeParse(voucherId).success) {
    return { error: "Invalid voucher ID." };
  }

  const supabase = await createSupabaseServerClient();
  const { data: voucher } = await supabase
    .from("fee_vouchers")
    .select("id, challan_no, paid_amount_pkr, status")
    .eq("tenant_id", ctx.tenant.id)
    .eq("id", voucherId)
    .maybeSingle();

  if (!voucher) {
    return { error: "Challan not found." };
  }
  if (Number(voucher.paid_amount_pkr) > 0) {
    return {
      error: `Cannot cancel ${voucher.challan_no} because PKR ${Number(voucher.paid_amount_pkr).toLocaleString()} has already been paid.`,
    };
  }

  const { error } = await supabase
    .from("fee_vouchers")
    .update({ status: "cancelled" })
    .eq("id", voucher.id)
    .eq("tenant_id", ctx.tenant.id);

  if (error) {
    return { error: error.message };
  }

  revalidateFeePaths(ctx.tenant.slug);
  return { success: true, message: `Cancelled challan ${voucher.challan_no}.` };
}

export async function collectCashPaymentAction(
  slug: string,
  _prev: FeesActionState,
  formData: FormData
): Promise<FeesActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["accountant", "school_admin"],
    nextPath: "/accountant",
  });

  const parsed = CollectCashPaymentSchema.safeParse({
    voucherId: formData.get("voucherId"),
    amountPkr: formData.get("amountPkr"),
    paymentMethod: formData.get("paymentMethod") || "cash",
    referenceNote:
      String(formData.get("referenceNote") ?? "").trim() || undefined,
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const supabase = await createSupabaseServerClient();
  const { data: voucherRow } = await supabase
    .from("fee_vouchers")
    .select("*")
    .eq("tenant_id", ctx.tenant.id)
    .eq("id", parsed.data.voucherId)
    .maybeSingle();

  const voucher = voucherRow as FeeVoucher | null;
  if (!voucher) {
    return { error: "Fee challan not found." };
  }
  if (voucher.status === "cancelled") {
    return { error: `Challan ${voucher.challan_no} is cancelled.` };
  }

  const remainingDue = Math.max(
    0,
    Math.round((Number(voucher.total_payable_pkr) - Number(voucher.paid_amount_pkr)) * 100) / 100
  );
  if (remainingDue <= 0) {
    return { error: `Challan ${voucher.challan_no} is already fully paid.` };
  }
  if (parsed.data.amountPkr > remainingDue) {
    return {
      error: `Payment exceeds remaining balance (PKR ${remainingDue.toLocaleString()}).`,
      fieldErrors: {
        amountPkr: [`Enter at most PKR ${remainingDue.toLocaleString()}.`],
      },
    };
  }

  const seqState = await getNextYearSequence(
    supabase,
    "fee_payments",
    "receipt_no",
    ctx.tenant.id,
    "RCP"
  );
  const receiptNo = formatSequentialCode("RCP", seqState.year, seqState.highest + 1);

  const { data: paymentInserted, error: payErr } = await supabase
    .from("fee_payments")
    .insert({
      tenant_id: ctx.tenant.id,
      voucher_id: voucher.id,
      student_id: voucher.student_id,
      receipt_no: receiptNo,
      amount_pkr: parsed.data.amountPkr,
      payment_method: parsed.data.paymentMethod,
      status: "verified",
      gateway_txn_ref: parsed.data.referenceNote || null,
      collected_by: ctx.userId,
    })
    .select("id")
    .single();

  if (payErr || !paymentInserted) {
    return {
      error:
        payErr && isUniqueViolation(payErr)
          ? `Receipt number ${receiptNo} collided; please submit again.`
          : payErr?.message || "Failed to record payment receipt.",
    };
  }

  const nextPaid =
    Math.round((Number(voucher.paid_amount_pkr) + parsed.data.amountPkr) * 100) /
    100;
  const nextStatus = resolveVoucherStatus({
    totalPayablePkr: Number(voucher.total_payable_pkr),
    paidAmountPkr: nextPaid,
    dueDate: voucher.due_date,
    todayIso: new Date().toISOString().slice(0, 10),
  });

  const { error: updErr } = await supabase
    .from("fee_vouchers")
    .update({ paid_amount_pkr: nextPaid, status: nextStatus })
    .eq("id", voucher.id)
    .eq("tenant_id", ctx.tenant.id);

  if (updErr) {
    return { error: updErr.message };
  }

  await supabase.from("audit_logs").insert({
    tenant_id: ctx.tenant.id,
    actor_user_id: ctx.userId,
    action: "fee.payment.collected",
    entity_type: "fee_payment",
    entity_id: paymentInserted.id,
    details: {
      receipt_no: receiptNo,
      challan_no: voucher.challan_no,
      amount_pkr: parsed.data.amountPkr,
      method: parsed.data.paymentMethod,
      voucher_status: nextStatus,
    },
  });

  const waReceiptSent = await queueAndAutoDispatchFeeReceipt({
    supabase,
    tenantId: ctx.tenant.id,
    tenantName: ctx.tenant.name,
    schoolShortName: ctx.tenant.short_name,
    actorUserId: ctx.userId,
    studentId: voucher.student_id,
    familyId: voucher.family_id,
    challanNo: voucher.challan_no,
    receiptNo,
    amountPkr: parsed.data.amountPkr,
  });

  revalidateFeePaths(ctx.tenant.slug);
  return {
    success: true,
    createdId: paymentInserted.id as string,
    createdCode: receiptNo,
    message: `Recorded ${PAYMENT_METHOD_LABELS[parsed.data.paymentMethod]} receipt ${receiptNo} for PKR ${parsed.data.amountPkr.toLocaleString()} (${voucher.challan_no} -> ${nextStatus.toUpperCase()})${waReceiptSent > 0 ? " — auto-sent WhatsApp receipt" : ""}.`,
  };
}

export async function reviewPendingPaymentAction(
  slug: string,
  _prev: FeesActionState,
  formData: FormData
): Promise<FeesActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["accountant", "school_admin"],
    nextPath: "/accountant",
  });

  const parsed = ReviewPendingPaymentSchema.safeParse({
    paymentId: formData.get("paymentId"),
    decision: formData.get("decision"),
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const supabase = await createSupabaseServerClient();
  const { data: paymentRow } = await supabase
    .from("fee_payments")
    .select("*")
    .eq("tenant_id", ctx.tenant.id)
    .eq("id", parsed.data.paymentId)
    .maybeSingle();

  const payment = paymentRow as FeePayment | null;
  if (!payment) {
    return { error: "Payment record not found." };
  }
  if (payment.status !== "pending") {
    return { error: `Receipt ${payment.receipt_no} has already been processed.` };
  }

  if (parsed.data.decision === "reject") {
    const { error } = await supabase
      .from("fee_payments")
      .update({
        status: "failed",
        collected_by: ctx.userId,
      })
      .eq("id", payment.id)
      .eq("tenant_id", ctx.tenant.id);

    if (error) return { error: error.message };

    revalidateFeePaths(ctx.tenant.slug);
    return {
      success: true,
      message: `Rejected online submission ${payment.receipt_no}.`,
    };
  }

  const { data: voucherRow } = await supabase
    .from("fee_vouchers")
    .select("*")
    .eq("tenant_id", ctx.tenant.id)
    .eq("id", payment.voucher_id)
    .maybeSingle();

  const voucher = voucherRow as FeeVoucher | null;
  if (!voucher || voucher.status === "cancelled") {
    return { error: "Associated challan is missing or cancelled." };
  }

  const remainingDue = Math.max(
    0,
    Number(voucher.total_payable_pkr) - Number(voucher.paid_amount_pkr)
  );
  if (Number(payment.amount_pkr) > remainingDue + 0.01) {
    return {
      error: `Cannot approve PKR ${Number(payment.amount_pkr).toLocaleString()} because remaining balance on ${voucher.challan_no} is PKR ${remainingDue.toLocaleString()}. Reject this duplicate or adjust the challan.`,
    };
  }

  const { error: payUpdErr } = await supabase
    .from("fee_payments")
    .update({
      status: "verified",
      collected_by: ctx.userId,
      paid_at: new Date().toISOString(),
    })
    .eq("id", payment.id)
    .eq("tenant_id", ctx.tenant.id);

  if (payUpdErr) return { error: payUpdErr.message };

  const nextPaid =
    Math.round((Number(voucher.paid_amount_pkr) + Number(payment.amount_pkr)) * 100) /
    100;
  const nextStatus = resolveVoucherStatus({
    totalPayablePkr: Number(voucher.total_payable_pkr),
    paidAmountPkr: nextPaid,
    dueDate: voucher.due_date,
    todayIso: new Date().toISOString().slice(0, 10),
  });

  const { error: vUpdErr } = await supabase
    .from("fee_vouchers")
    .update({ paid_amount_pkr: nextPaid, status: nextStatus })
    .eq("id", voucher.id)
    .eq("tenant_id", ctx.tenant.id);

  if (vUpdErr) return { error: vUpdErr.message };

  await supabase.from("audit_logs").insert({
    tenant_id: ctx.tenant.id,
    actor_user_id: ctx.userId,
    action: "fee.payment.approved_online",
    entity_type: "fee_payment",
    entity_id: payment.id,
    details: {
      receipt_no: payment.receipt_no,
      challan_no: voucher.challan_no,
      amount_pkr: payment.amount_pkr,
      gateway_txn_ref: payment.gateway_txn_ref,
    },
  });

  const waReceiptSent = await queueAndAutoDispatchFeeReceipt({
    supabase,
    tenantId: ctx.tenant.id,
    tenantName: ctx.tenant.name,
    schoolShortName: ctx.tenant.short_name,
    actorUserId: ctx.userId,
    studentId: payment.student_id,
    familyId: voucher.family_id,
    challanNo: voucher.challan_no,
    receiptNo: payment.receipt_no,
    amountPkr: Number(payment.amount_pkr),
  });

  revalidateFeePaths(ctx.tenant.slug);
  return {
    success: true,
    message: `Approved ${payment.receipt_no} (${PAYMENT_METHOD_LABELS[payment.payment_method]}) — ${voucher.challan_no} marked ${nextStatus.toUpperCase()}${waReceiptSent > 0 ? " — auto-sent WhatsApp receipt" : ""}.`,
  };
}

export async function saveGatewayConfigAction(
  slug: string,
  _prev: FeesActionState,
  formData: FormData
): Promise<FeesActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/accountant/structures",
  });

  const parsed = SaveGatewayConfigSchema.safeParse({
    provider: formData.get("provider"),
    isEnabled: formData.get("isEnabled") === "on",
    isSandbox: formData.get("isSandbox") === "on",
    merchantId: String(formData.get("merchantId") ?? "").trim() || undefined,
    storeId: String(formData.get("storeId") ?? "").trim() || undefined,
    accountTitle:
      String(formData.get("accountTitle") ?? "").trim() || undefined,
    webhookSecret:
      String(formData.get("webhookSecret") ?? "").trim() || undefined,
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  const supabase = await createSupabaseServerClient();
  const payload: Record<string, unknown> = {
    tenant_id: ctx.tenant.id,
    provider: parsed.data.provider,
    is_enabled: parsed.data.isEnabled,
    is_sandbox: parsed.data.isSandbox,
    merchant_id: parsed.data.merchantId || null,
    store_id: parsed.data.accountTitle || parsed.data.storeId || null,
    updated_by: ctx.userId,
  };
  if (parsed.data.webhookSecret) {
    payload.webhook_secret = parsed.data.webhookSecret;
  }

  const { error } = await supabase
    .from("payment_gateway_configs")
    .upsert(payload, { onConflict: "tenant_id,provider" });

  if (error) {
    return { error: error.message };
  }

  revalidateFeePaths(ctx.tenant.slug);
  return {
    success: true,
    message: `Saved ${parsed.data.provider === "jazzcash" ? "JazzCash" : "EasyPaisa"} gateway settings.`,
  };
}

export async function submitParentPaymentProofAction(
  slug: string,
  _prev: FeesActionState,
  formData: FormData
): Promise<FeesActionState> {
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["parent"],
    nextPath: "/parent",
  });

  if (!hasServiceRoleEnv()) {
    return {
      error:
        "Online payment submission requires SUPABASE_SERVICE_ROLE_KEY in .env.local.",
    };
  }

  const parsed = SubmitParentPaymentProofSchema.safeParse({
    voucherId: formData.get("voucherId"),
    amountPkr: formData.get("amountPkr"),
    paymentMethod: formData.get("paymentMethod"),
    gatewayTxnRef: formData.get("gatewayTxnRef"),
    senderNote: String(formData.get("senderNote") ?? "").trim() || undefined,
  });

  if (!parsed.success) {
    return failValidation(parsed.error);
  }

  // Verify voucher belongs to this logged-in parent's family using RLS-scoped server client
  const supabase = await createSupabaseServerClient();
  const { data: voucherRow } = await supabase
    .from("fee_vouchers")
    .select("*")
    .eq("tenant_id", ctx.tenant.id)
    .eq("id", parsed.data.voucherId)
    .maybeSingle();

  const voucher = voucherRow as FeeVoucher | null;
  if (!voucher) {
    return { error: "Fee challan not found under your household account." };
  }
  if (voucher.status === "cancelled" || voucher.status === "paid") {
    return { error: `Challan ${voucher.challan_no} is already ${voucher.status}.` };
  }

  const remainingDue = Math.max(
    0,
    Number(voucher.total_payable_pkr) - Number(voucher.paid_amount_pkr)
  );
  if (parsed.data.amountPkr > remainingDue) {
    return {
      error: `Amount exceeds remaining balance (PKR ${remainingDue.toLocaleString()}).`,
      fieldErrors: {
        amountPkr: [`Enter at most PKR ${remainingDue.toLocaleString()}.`],
      },
    };
  }

  const admin = createSupabaseAdminClient();
  const seqState = await getNextYearSequence(
    admin,
    "fee_payments",
    "receipt_no",
    ctx.tenant.id,
    "ONL"
  );
  const receiptNo = formatSequentialCode("ONL", seqState.year, seqState.highest + 1);

  const { data: insertedPay, error: insertErr } = await admin
    .from("fee_payments")
    .insert({
      tenant_id: ctx.tenant.id,
      voucher_id: voucher.id,
      student_id: voucher.student_id,
      receipt_no: receiptNo,
      amount_pkr: parsed.data.amountPkr,
      payment_method: parsed.data.paymentMethod,
      status: "pending",
      gateway_txn_ref: parsed.data.gatewayTxnRef,
      gateway_raw_payload: {
        submitted_by_parent_user_id: ctx.userId,
        note: parsed.data.senderNote ?? null,
      },
      collected_by: ctx.userId,
    })
    .select("id")
    .single();

  if (insertErr || !insertedPay) {
    return { error: insertErr?.message || "Failed to submit online payment reference." };
  }

  revalidateFeePaths(ctx.tenant.slug);
  return {
    success: true,
    createdId: insertedPay.id as string,
    createdCode: receiptNo,
    message: `Submitted ${PAYMENT_METHOD_LABELS[parsed.data.paymentMethod]} payment proof (${receiptNo}) for ${voucher.challan_no}. It will show as Paid once Accountant approves or gateway webhook confirms.`,
  };
}

