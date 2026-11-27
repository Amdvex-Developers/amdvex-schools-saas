import { NextResponse, type NextRequest } from "next/server";
import * as z from "zod";
import { getSessionUser } from "@/lib/auth/dal";
import { getAppDomainConfig, hasSupabaseEnv } from "@/lib/env";
import { generateChallanPdfBytes } from "@/lib/fees/challan-pdf";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { resolveHostTenant } from "@/lib/tenant/host";
import type {
  Family,
  FeeVoucher,
  FeeVoucherItem,
  SchoolClass,
  SchoolSection,
  Student,
  Tenant,
} from "@/types/database";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ voucherId: string }> }
) {
  const { voucherId } = await context.params;
  if (!z.uuid().safeParse(voucherId).success) {
    return NextResponse.json({ error: "Invalid voucher ID." }, { status: 400 });
  }

  if (!hasSupabaseEnv()) {
    return NextResponse.json(
      { error: "Supabase credentials are not configured." },
      { status: 503 }
    );
  }

  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const supabase = await createSupabaseServerClient();
  const { data: voucherRow, error: vErr } = await supabase
    .from("fee_vouchers")
    .select("*")
    .eq("id", voucherId)
    .maybeSingle();

  const voucher = voucherRow as FeeVoucher | null;
  if (vErr || !voucher) {
    return NextResponse.json(
      { error: "Fee challan not found or access denied." },
      { status: 404 }
    );
  }

  const [tenantRes, studentRes, familyRes, itemsRes] = await Promise.all([
    supabase.from("tenants").select("*").eq("id", voucher.tenant_id).maybeSingle(),
    supabase
      .from("students")
      .select("*")
      .eq("tenant_id", voucher.tenant_id)
      .eq("id", voucher.student_id)
      .maybeSingle(),
    supabase
      .from("families")
      .select("*")
      .eq("tenant_id", voucher.tenant_id)
      .eq("id", voucher.family_id)
      .maybeSingle(),
    supabase
      .from("fee_voucher_items")
      .select("*")
      .eq("tenant_id", voucher.tenant_id)
      .eq("voucher_id", voucher.id),
  ]);

  const tenant = tenantRes.data as Tenant | null;
  const student = studentRes.data as Student | null;
  const family = familyRes.data as Family | null;
  const items = (itemsRes.data as FeeVoucherItem[] | null) ?? [];

  if (!tenant || !student || !family) {
    return NextResponse.json(
      { error: "Associated campus or student records missing." },
      { status: 404 }
    );
  }

  const { rootDomain } = getAppDomainConfig();
  const hostInfo = resolveHostTenant(
    request.headers.get("x-forwarded-host") ?? request.headers.get("host"),
    rootDomain
  );
  if (hostInfo.tenantSlug && hostInfo.tenantSlug !== tenant.slug) {
    return NextResponse.json(
      { error: "Fee challan belongs to a different school subdomain." },
      { status: 403 }
    );
  }

  const [clsRes, secRes] = await Promise.all([
    supabase
      .from("classes")
      .select("name")
      .eq("tenant_id", tenant.id)
      .eq("id", student.class_id)
      .maybeSingle(),
    student.section_id
      ? supabase
          .from("sections")
          .select("name")
          .eq("tenant_id", tenant.id)
          .eq("id", student.section_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const pdfBytes = await generateChallanPdfBytes({
    challanNo: voucher.challan_no,
    barcodeValue: voucher.barcode_value,
    billingMonth: voucher.billing_month,
    issueDate: voucher.issue_date,
    dueDate: voucher.due_date,
    status: voucher.status,
    subtotalPkr: Number(voucher.subtotal_pkr),
    discountPkr: Number(voucher.discount_pkr),
    arrearsPkr: Number(voucher.arrears_pkr),
    lateFeePkr: Number(voucher.late_fee_pkr),
    writeOffPkr: Number(voucher.write_off_pkr),
    totalPayablePkr: Number(voucher.total_payable_pkr),
    paidAmountPkr: Number(voucher.paid_amount_pkr),
    notes: voucher.notes,
    schoolName: tenant.name,
    schoolCity: tenant.city,
    schoolProvince: tenant.province,
    schoolPhone: tenant.phone,
    schoolAddress: tenant.address,
    schoolPrimaryColor: tenant.primary_color,
    studentName: student.full_name,
    admissionNo: student.admission_no,
    className: (clsRes.data as Pick<SchoolClass, "name"> | null)?.name ?? "Class",
    sectionName: (secRes.data as Pick<SchoolSection, "name"> | null)?.name ?? null,
    fatherName: family.father_name,
    fatherCnic: family.father_cnic,
    familyCode: family.family_code,
    items,
  });

  const download = request.nextUrl.searchParams.get("download") === "1";
  const safeCode = voucher.challan_no.replace(/[^A-Za-z0-9_-]/g, "_");

  return new NextResponse(Buffer.from(pdfBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${safeCode}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}

