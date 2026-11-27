import { NextResponse, type NextRequest } from "next/server";
import * as z from "zod";
import { fetchResultCardPdfInputsBySummaries } from "@/lib/academics-ops/queries";
import { generateResultCardsPdfBytes } from "@/lib/academics-ops/result-card-pdf";
import { getSessionUser } from "@/lib/auth/dal";
import { getAppDomainConfig, hasSupabaseEnv } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { resolveHostTenant } from "@/lib/tenant/host";
import type { ExamResultSummary, ExamTerm, Tenant } from "@/types/database";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ termId: string }> }
) {
  const { termId } = await context.params;
  const classId = request.nextUrl.searchParams.get("classId") ?? "";

  if (!z.uuid().safeParse(termId).success || !z.uuid().safeParse(classId).success) {
    return NextResponse.json(
      { error: "Provide valid termId and classId query parameter." },
      { status: 400 }
    );
  }

  if (!hasSupabaseEnv()) {
    return NextResponse.json(
      { error: "Supabase credentials not configured." },
      { status: 503 }
    );
  }

  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const supabase = await createSupabaseServerClient();
  const { data: termRow } = await supabase
    .from("exam_terms")
    .select("*")
    .eq("id", termId)
    .maybeSingle();

  const term = termRow as ExamTerm | null;
  if (!term) {
    return NextResponse.json(
      { error: "Exam term not found or access denied." },
      { status: 404 }
    );
  }

  const [tenantRes, membershipRes, summariesRes] = await Promise.all([
    supabase.from("tenants").select("*").eq("id", term.tenant_id).maybeSingle(),
    supabase
      .from("tenant_memberships")
      .select("role")
      .eq("tenant_id", term.tenant_id)
      .eq("user_id", user.id)
      .eq("is_active", true)
      .maybeSingle(),
    supabase
      .from("exam_result_summaries")
      .select("*")
      .eq("tenant_id", term.tenant_id)
      .eq("exam_term_id", term.id)
      .eq("class_id", classId)
      .order("class_position", { ascending: true }),
  ]);

  const tenant = tenantRes.data as Tenant | null;
  const role = (membershipRes.data as { role?: string } | null)?.role;
  const summaries = (summariesRes.data as ExamResultSummary[] | null) ?? [];

  if (!tenant || (role !== "school_admin" && role !== "teacher")) {
    return NextResponse.json(
      { error: "Only school staff can export bulk class result cards." },
      { status: 403 }
    );
  }

  const { rootDomain } = getAppDomainConfig();
  const hostInfo = resolveHostTenant(
    request.headers.get("x-forwarded-host") ?? request.headers.get("host"),
    rootDomain
  );
  if (hostInfo.tenantSlug && hostInfo.tenantSlug !== tenant.slug) {
    return NextResponse.json(
      { error: "Exam term belongs to another subdomain." },
      { status: 403 }
    );
  }

  if (summaries.length === 0) {
    return NextResponse.json(
      { error: "No computed result summaries found for this class and term yet." },
      { status: 404 }
    );
  }

  const inputs = await fetchResultCardPdfInputsBySummaries({
    tenantId: tenant.id,
    school: tenant,
    summaries,
  });

  const pdfBytes = await generateResultCardsPdfBytes(inputs);
  const safeName = term.name.replace(/[^A-Za-z0-9_-]/g, "_");

  return new NextResponse(Buffer.from(pdfBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="Bulk_ResultCards_${safeName}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}

