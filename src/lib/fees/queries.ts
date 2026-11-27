import "server-only";
import type { AuthenticatedTenantContext } from "@/lib/auth/dal";
import { hasServiceRoleEnv } from "@/lib/env";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "@/lib/supabase/server";
import type {
  AcademicYear,
  Family,
  FeeHead,
  FeePayment,
  FeeStructure,
  FeeVoucher,
  FeeVoucherItem,
  PaymentGatewayConfig,
  PaymentGatewayProvider,
  PaymentWebhookLog,
  SchoolClass,
  SchoolSection,
  Student,
  StudentScholarship,
} from "@/types/database";

export interface FeeStructureJoinedRow extends FeeStructure {
  className: string;
  feeHeadName: string;
  frequency: FeeHead["frequency"];
  academicYearName: string;
}

export interface StudentScholarshipJoinedRow extends StudentScholarship {
  studentName: string;
  admissionNo: string;
  className: string;
  feeHeadName: string | null;
}

export interface FeePaymentJoinedRow extends FeePayment {
  challanNo: string;
  barcodeValue: string;
  studentName: string;
  admissionNo: string;
  className: string;
  fatherName: string;
}

export interface FeeVoucherFullRow extends FeeVoucher {
  studentName: string;
  admissionNo: string;
  classId: string;
  className: string;
  sectionName: string | null;
  fatherName: string;
  fatherCnic: string;
  fatherPhone: string;
  familyCode: string;
  siblingOrder: number;
  siblingDiscountPercent: number;
  remainingDuePkr: number;
  items: FeeVoucherItem[];
  payments: FeePayment[];
}

export interface GatewayPublicStatus {
  provider: PaymentGatewayProvider;
  isEnabled: boolean;
  isSandbox: boolean;
  merchantId: string | null;
  storeId: string | null;
  webhookConfigured: boolean;
}

export interface AccountantWorkspaceData {
  feeHeads: FeeHead[];
  structures: FeeStructureJoinedRow[];
  scholarships: StudentScholarshipJoinedRow[];
  vouchers: FeeVoucherFullRow[];
  payments: FeePaymentJoinedRow[];
  pendingPayments: FeePaymentJoinedRow[];
  webhookLogs: PaymentWebhookLog[];
  gateways: GatewayPublicStatus[];
  classes: SchoolClass[];
  sections: SchoolSection[];
  years: AcademicYear[];
  students: Array<
    Pick<
      Student,
      | "id"
      | "full_name"
      | "admission_no"
      | "class_id"
      | "section_id"
      | "family_id"
      | "status"
      | "sibling_order"
    > & { className: string; fatherName: string; siblingDiscountPercent: number }
  >;
  metrics: {
    todayCollectedPkr: number;
    monthCollectedPkr: number;
    totalReceivablesPkr: number;
    openVouchersCount: number;
    pendingOnlineApprovalsCount: number;
  };
  serviceRoleConfigured: boolean;
}

export interface ParentFeesData {
  families: Family[];
  students: Array<
    Student & {
      className: string;
      sectionName: string | null;
    }
  >;
  vouchers: FeeVoucherFullRow[];
  payments: FeePaymentJoinedRow[];
  gateways: GatewayPublicStatus[];
  pendingTotalPkr: number;
  paidThisMonthPkr: number;
  serviceRoleConfigured: boolean;
}

function buildVoucherFullRows(input: {
  vouchers: FeeVoucher[];
  items: FeeVoucherItem[];
  payments: FeePayment[];
  students: Student[];
  families: Family[];
  classes: SchoolClass[];
  sections: SchoolSection[];
}): {
  voucherRows: FeeVoucherFullRow[];
  paymentRows: FeePaymentJoinedRow[];
} {
  const studentMap = new Map(input.students.map((s) => [s.id, s]));
  const familyMap = new Map(input.families.map((f) => [f.id, f]));
  const classMap = new Map(input.classes.map((c) => [c.id, c]));
  const sectionMap = new Map(input.sections.map((s) => [s.id, s]));
  const voucherMap = new Map(input.vouchers.map((v) => [v.id, v]));

  const itemsByVoucher = new Map<string, FeeVoucherItem[]>();
  for (const item of input.items) {
    const arr = itemsByVoucher.get(item.voucher_id) ?? [];
    arr.push(item);
    itemsByVoucher.set(item.voucher_id, arr);
  }

  const paymentsByVoucher = new Map<string, FeePayment[]>();
  for (const p of input.payments) {
    const arr = paymentsByVoucher.get(p.voucher_id) ?? [];
    arr.push(p);
    paymentsByVoucher.set(p.voucher_id, arr);
  }

  const voucherRows: FeeVoucherFullRow[] = input.vouchers.map((v) => {
    const st = studentMap.get(v.student_id);
    const fam = familyMap.get(v.family_id);
    const cls = st ? classMap.get(st.class_id) : undefined;
    const sec = st?.section_id ? sectionMap.get(st.section_id) : undefined;

    return {
      ...v,
      subtotal_pkr: Number(v.subtotal_pkr),
      discount_pkr: Number(v.discount_pkr),
      arrears_pkr: Number(v.arrears_pkr),
      late_fee_pkr: Number(v.late_fee_pkr),
      write_off_pkr: Number(v.write_off_pkr),
      total_payable_pkr: Number(v.total_payable_pkr),
      paid_amount_pkr: Number(v.paid_amount_pkr),
      studentName: st?.full_name ?? "Student",
      admissionNo: st?.admission_no ?? "—",
      classId: st?.class_id ?? "",
      className: cls?.name ?? "Class",
      sectionName: sec?.name ?? null,
      fatherName: fam?.father_name ?? "—",
      fatherCnic: fam?.father_cnic ?? "—",
      fatherPhone: fam?.father_phone ?? "—",
      familyCode: fam?.family_code ?? "—",
      siblingOrder: st?.sibling_order ?? 1,
      siblingDiscountPercent: Number(fam?.sibling_discount_percent ?? 0),
      remainingDuePkr:
        v.status === "cancelled"
          ? 0
          : Math.max(0, Number(v.total_payable_pkr) - Number(v.paid_amount_pkr)),
      items: itemsByVoucher.get(v.id) ?? [],
      payments: paymentsByVoucher.get(v.id) ?? [],
    };
  });

  const paymentRows: FeePaymentJoinedRow[] = input.payments.map((p) => {
    const v = voucherMap.get(p.voucher_id);
    const st = studentMap.get(p.student_id);
    const fam = st ? familyMap.get(st.family_id) : undefined;
    const cls = st ? classMap.get(st.class_id) : undefined;

    return {
      ...p,
      amount_pkr: Number(p.amount_pkr),
      challanNo: v?.challan_no ?? "—",
      barcodeValue: v?.barcode_value ?? "—",
      studentName: st?.full_name ?? "Student",
      admissionNo: st?.admission_no ?? "—",
      className: cls?.name ?? "Class",
      fatherName: fam?.father_name ?? "—",
    };
  });

  return { voucherRows, paymentRows };
}

function normalizeGateways(configs: PaymentGatewayConfig[]): GatewayPublicStatus[] {
  const map = new Map(configs.map((c) => [c.provider, c]));
  const providers: PaymentGatewayProvider[] = ["jazzcash", "easypaisa"];
  return providers.map((provider) => {
    const row = map.get(provider);
    return {
      provider,
      isEnabled: row?.is_enabled ?? false,
      isSandbox: row?.is_sandbox ?? true,
      merchantId: row?.merchant_id ?? null,
      storeId: row?.store_id ?? null,
      webhookConfigured: Boolean(row?.webhook_secret),
    };
  });
}

async function fetchGatewayStatusesForTenant(
  tenantId: string
): Promise<GatewayPublicStatus[]> {
  if (hasServiceRoleEnv()) {
    const admin = createSupabaseAdminClient();
    const { data } = await admin
      .from("payment_gateway_configs")
      .select(
        "id, tenant_id, provider, is_enabled, is_sandbox, merchant_id, store_id, webhook_secret, updated_by, updated_at"
      )
      .eq("tenant_id", tenantId);
    return normalizeGateways((data as PaymentGatewayConfig[] | null) ?? []);
  }
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("payment_gateway_configs")
    .select("*")
    .eq("tenant_id", tenantId);
  return normalizeGateways((data as PaymentGatewayConfig[] | null) ?? []);
}

export async function getAccountantWorkspaceData(
  ctx: AuthenticatedTenantContext
): Promise<AccountantWorkspaceData> {
  const supabase = await createSupabaseServerClient();
  const tenantId = ctx.tenant.id;

  const [
    headsRes,
    structuresRes,
    scholarshipsRes,
    vouchersRes,
    itemsRes,
    paymentsRes,
    webhookLogsRes,
    classesRes,
    sectionsRes,
    yearsRes,
    studentsRes,
    familiesRes,
    gateways,
  ] = await Promise.all([
    supabase
      .from("fee_heads")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("name", { ascending: true }),
    supabase
      .from("fee_structures")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false }),
    supabase
      .from("student_scholarships")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false }),
    supabase
      .from("fee_vouchers")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("billing_month", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase.from("fee_voucher_items").select("*").eq("tenant_id", tenantId),
    supabase
      .from("fee_payments")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("paid_at", { ascending: false }),
    supabase
      .from("payment_webhook_logs")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("received_at", { ascending: false })
      .limit(30),
    supabase
      .from("classes")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("level_order", { ascending: true }),
    supabase
      .from("sections")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("name", { ascending: true }),
    supabase
      .from("academic_years")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("start_date", { ascending: false }),
    supabase
      .from("students")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("full_name", { ascending: true }),
    supabase.from("families").select("*").eq("tenant_id", tenantId),
    fetchGatewayStatusesForTenant(tenantId),
  ]);

  const feeHeads = (headsRes.data as FeeHead[] | null) ?? [];
  const rawStructures = (structuresRes.data as FeeStructure[] | null) ?? [];
  const rawScholarships =
    (scholarshipsRes.data as StudentScholarship[] | null) ?? [];
  const rawVouchers = (vouchersRes.data as FeeVoucher[] | null) ?? [];
  const rawItems = (itemsRes.data as FeeVoucherItem[] | null) ?? [];
  const rawPayments = (paymentsRes.data as FeePayment[] | null) ?? [];
  const webhookLogs =
    (webhookLogsRes.data as PaymentWebhookLog[] | null) ?? [];
  const classes = (classesRes.data as SchoolClass[] | null) ?? [];
  const sections = (sectionsRes.data as SchoolSection[] | null) ?? [];
  const years = (yearsRes.data as AcademicYear[] | null) ?? [];
  const rawStudents = (studentsRes.data as Student[] | null) ?? [];
  const rawFamilies = (familiesRes.data as Family[] | null) ?? [];

  const classMap = new Map(classes.map((c) => [c.id, c]));
  const headMap = new Map(feeHeads.map((h) => [h.id, h]));
  const yearMap = new Map(years.map((y) => [y.id, y]));
  const studentMap = new Map(rawStudents.map((s) => [s.id, s]));
  const familyMap = new Map(rawFamilies.map((f) => [f.id, f]));

  const structures: FeeStructureJoinedRow[] = rawStructures.map((st) => {
    const head = headMap.get(st.fee_head_id);
    return {
      ...st,
      amount_pkr: Number(st.amount_pkr),
      late_fee_pkr: Number(st.late_fee_pkr),
      className: classMap.get(st.class_id)?.name ?? "Class",
      feeHeadName: head?.name ?? "Fee Head",
      frequency: head?.frequency ?? "monthly",
      academicYearName: yearMap.get(st.academic_year_id)?.name ?? "Year",
    };
  });

  const scholarships: StudentScholarshipJoinedRow[] = rawScholarships.map(
    (sc) => {
      const student = studentMap.get(sc.student_id);
      return {
        ...sc,
        discount_value: Number(sc.discount_value),
        studentName: student?.full_name ?? "Student",
        admissionNo: student?.admission_no ?? "—",
        className: student ? classMap.get(student.class_id)?.name ?? "Class" : "—",
        feeHeadName: sc.applies_to_fee_head_id
          ? headMap.get(sc.applies_to_fee_head_id)?.name ?? null
          : null,
      };
    }
  );

  const { voucherRows, paymentRows } = buildVoucherFullRows({
    vouchers: rawVouchers,
    items: rawItems,
    payments: rawPayments,
    students: rawStudents,
    families: rawFamilies,
    classes,
    sections,
  });

  const todayPrefix = new Date().toISOString().slice(0, 10);
  const monthPrefix = todayPrefix.slice(0, 7);

  const verifiedPayments = paymentRows.filter((p) => p.status === "verified");
  const todayCollectedPkr = verifiedPayments
    .filter((p) => p.paid_at.slice(0, 10) === todayPrefix)
    .reduce((sum, p) => sum + p.amount_pkr, 0);
  const monthCollectedPkr = verifiedPayments
    .filter((p) => p.paid_at.slice(0, 7) === monthPrefix)
    .reduce((sum, p) => sum + p.amount_pkr, 0);

  const openVouchers = voucherRows.filter(
    (v) =>
      v.status === "unpaid" ||
      v.status === "partial" ||
      v.status === "overdue"
  );
  const totalReceivablesPkr = openVouchers.reduce(
    (sum, v) => sum + v.remainingDuePkr,
    0
  );
  const pendingPayments = paymentRows.filter((p) => p.status === "pending");

  const students = rawStudents.map((s) => {
    const fam = familyMap.get(s.family_id);
    return {
      id: s.id,
      full_name: s.full_name,
      admission_no: s.admission_no,
      class_id: s.class_id,
      section_id: s.section_id,
      family_id: s.family_id,
      status: s.status,
      sibling_order: s.sibling_order,
      className: classMap.get(s.class_id)?.name ?? "Class",
      fatherName: fam?.father_name ?? "—",
      siblingDiscountPercent: Number(fam?.sibling_discount_percent ?? 0),
    };
  });

  return {
    feeHeads,
    structures,
    scholarships,
    vouchers: voucherRows,
    payments: paymentRows,
    pendingPayments,
    webhookLogs,
    gateways,
    classes,
    sections,
    years,
    students,
    metrics: {
      todayCollectedPkr,
      monthCollectedPkr,
      totalReceivablesPkr,
      openVouchersCount: openVouchers.length,
      pendingOnlineApprovalsCount: pendingPayments.length,
    },
    serviceRoleConfigured: hasServiceRoleEnv(),
  };
}

export async function getParentFeesData(
  ctx: AuthenticatedTenantContext
): Promise<ParentFeesData> {
  const supabase = await createSupabaseServerClient();
  const tenantId = ctx.tenant.id;

  const [
    familiesRes,
    studentsRes,
    classesRes,
    sectionsRes,
    vouchersRes,
    itemsRes,
    paymentsRes,
    gateways,
  ] = await Promise.all([
    supabase.from("families").select("*").eq("tenant_id", tenantId),
    supabase.from("students").select("*").eq("tenant_id", tenantId),
    supabase
      .from("classes")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("level_order", { ascending: true }),
    supabase.from("sections").select("*").eq("tenant_id", tenantId),
    supabase
      .from("fee_vouchers")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("billing_month", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase.from("fee_voucher_items").select("*").eq("tenant_id", tenantId),
    supabase
      .from("fee_payments")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("paid_at", { ascending: false }),
    fetchGatewayStatusesForTenant(tenantId),
  ]);

  const families = (familiesRes.data as Family[] | null) ?? [];
  const rawStudents = (studentsRes.data as Student[] | null) ?? [];
  const classes = (classesRes.data as SchoolClass[] | null) ?? [];
  const sections = (sectionsRes.data as SchoolSection[] | null) ?? [];
  const rawVouchers = (vouchersRes.data as FeeVoucher[] | null) ?? [];
  const rawItems = (itemsRes.data as FeeVoucherItem[] | null) ?? [];
  const rawPayments = (paymentsRes.data as FeePayment[] | null) ?? [];

  const classMap = new Map(classes.map((c) => [c.id, c]));
  const sectionMap = new Map(sections.map((s) => [s.id, s]));

  const { voucherRows, paymentRows } = buildVoucherFullRows({
    vouchers: rawVouchers,
    items: rawItems,
    payments: rawPayments,
    students: rawStudents,
    families,
    classes,
    sections,
  });

  const pendingTotalPkr = voucherRows
    .filter((v) => v.status !== "cancelled")
    .reduce((sum, v) => sum + v.remainingDuePkr, 0);

  const monthPrefix = new Date().toISOString().slice(0, 7);
  const paidThisMonthPkr = paymentRows
    .filter((p) => p.status === "verified" && p.paid_at.slice(0, 7) === monthPrefix)
    .reduce((sum, p) => sum + p.amount_pkr, 0);

  return {
    families,
    students: rawStudents.map((s) => ({
      ...s,
      className: classMap.get(s.class_id)?.name ?? "Class",
      sectionName: s.section_id
        ? sectionMap.get(s.section_id)?.name ?? null
        : null,
    })),
    vouchers: voucherRows,
    payments: paymentRows,
    gateways,
    pendingTotalPkr,
    paidThisMonthPkr,
    serviceRoleConfigured: hasServiceRoleEnv(),
  };
}

