import { NextResponse, type NextRequest } from "next/server";
import * as z from "zod";
import { generateCertificatePdfBytes } from "@/lib/admissions/certificate-pdf";
import { buildCertificateVerificationUrl } from "@/lib/admissions/schemas";
import { getSessionUser } from "@/lib/auth/dal";
import { getAppDomainConfig, hasSupabaseEnv } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { resolveHostTenant } from "@/lib/tenant/host";
import type { Family, Student, StudentCertificate, Tenant } from "@/types/database";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ certificateId: string }> }
) {
  const { certificateId } = await context.params;

  if (!z.uuid().safeParse(certificateId).success) {
    return NextResponse.json({ error: "Invalid certificate ID." }, { status: 400 });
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
  const { data: certRow, error: certErr } = await supabase
    .from("student_certificates")
    .select("*")
    .eq("id", certificateId)
    .maybeSingle();

  const cert = certRow as StudentCertificate | null;
  if (certErr || !cert) {
    return NextResponse.json(
      { error: "Certificate not found or access denied." },
      { status: 404 }
    );
  }

  const [tenantRes, studentRes] = await Promise.all([
    supabase.from("tenants").select("*").eq("id", cert.tenant_id).maybeSingle(),
    supabase
      .from("students")
      .select("*")
      .eq("tenant_id", cert.tenant_id)
      .eq("id", cert.student_id)
      .maybeSingle(),
  ]);

  const tenant = tenantRes.data as Tenant | null;
  const student = studentRes.data as Student | null;

  if (!tenant || !student) {
    return NextResponse.json(
      { error: "Associated campus or student record not found." },
      { status: 404 }
    );
  }

  const { rootDomain, protocol } = getAppDomainConfig();
  const hostInfo = resolveHostTenant(
    request.headers.get("x-forwarded-host") ?? request.headers.get("host"),
    rootDomain
  );
  if (hostInfo.tenantSlug && hostInfo.tenantSlug !== tenant.slug) {
    return NextResponse.json(
      { error: "Certificate does not belong to this school subdomain." },
      { status: 403 }
    );
  }

  const { data: familyRow } = await supabase
    .from("families")
    .select("*")
    .eq("tenant_id", cert.tenant_id)
    .eq("id", student.family_id)
    .maybeSingle();

  const family = familyRow as Family | null;
  if (!family) {
    return NextResponse.json(
      { error: "Associated household record not found." },
      { status: 404 }
    );
  }

  const verificationUrl = buildCertificateVerificationUrl(
    cert.verification_token,
    rootDomain,
    protocol
  );

  const pdfBytes = await generateCertificatePdfBytes({
    certificateNo: cert.certificate_no,
    certificateType: cert.certificate_type,
    issueDate: cert.issue_date,
    verificationToken: cert.verification_token,
    verificationUrl,
    conductRating: cert.conduct_rating,
    lastClassName: cert.last_class_name,
    remarks: cert.remarks,
    revokedAt: cert.revoked_at,
    schoolName: tenant.name,
    schoolCity: tenant.city,
    schoolProvince: tenant.province,
    schoolAddress: tenant.address,
    schoolPhone: tenant.phone,
    schoolRegNo: tenant.registration_no,
    schoolEmisCode: tenant.emis_code,
    schoolPrimaryColor: tenant.primary_color,
    studentName: student.full_name,
    admissionNo: student.admission_no,
    dateOfBirth: student.date_of_birth,
    admissionDate: student.admission_date,
    bFormNo: student.b_form_no,
    fatherName: family.father_name,
    fatherCnic: family.father_cnic,
  });

  const download = request.nextUrl.searchParams.get("download") === "1";
  const safeCode = cert.certificate_no.replace(/[^A-Za-z0-9_-]/g, "_");
  const safeName = `${safeCode}_${cert.certificate_type}.pdf`;

  return new NextResponse(Buffer.from(pdfBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${safeName}"`,
      "Cache-Control": "no-store",
    },
  });
}

