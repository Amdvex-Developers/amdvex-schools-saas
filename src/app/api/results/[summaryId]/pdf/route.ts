import { NextResponse, type NextRequest } from "next/server";
import * as z from "zod";
import { fetchResultCardPdfInputsBySummaries } from "@/lib/academics-ops/queries";
import { generateResultCardsPdfBytes } from "@/lib/academics-ops/result-card-pdf";
import { getSessionUser } from "@/lib/auth/dal";
import { getAppDomainConfig, hasSupabaseEnv } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { resolveHostTenant } from "@/lib/tenant/host";
import type { ExamResultSummary, Tenant } from "@/types/database";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ summaryId: string }> }
) {
  const { summaryId } = await context.params;
  if (!z.uuid().safeParse(summaryId).success) {
    return NextResponse.json({ error: "Invalid result summary ID." }, { status: 400 });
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
  const { data: sumRow } = await supabase
    .from("exam_result_summaries")
    .select("*")
    .eq("id", summaryId)
    .maybeSingle();

  const summary = sumRow as ExamResultSummary | null;
  if (!summary) {
    return NextResponse.json(
      { error: "Result card not found or access denied." },
      { status: 404 }
    );
  }

  const { data: tenantRow } = await supabase
    .from("tenants")
    .select("*")
    .eq("id", summary.tenant_id)
    .maybeSingle();

  const tenant = tenantRow as Tenant | null;
  if (!tenant) {
    return NextResponse.json({ error: "Campus not found." }, { status: 404 });
  }

  const { rootDomain } = getAppDomainConfig();
  const hostInfo = resolveHostTenant(
    request.headers.get("x-forwarded-host") ?? request.headers.get("host"),
    rootDomain
  );
  if (hostInfo.tenantSlug && hostInfo.tenantSlug !== tenant.slug) {
    return NextResponse.json(
      { error: "Result card belongs to a different school subdomain." },
      { status: 403 }
    );
  }

  // Also load peer count cleanly for Position "X of N"
  const { data: peerSummaries } = await supabase
    .from("exam_result_summaries")
    .select("id")
    .eq("tenant_id", tenant.id)
    .eq("exam_term_id", summary.exam_term_id)
    .eq("class_id", summary.class_id);

  const inputs = await fetchResultCardPdfInputsBySummaries({
    tenantId: tenant.id,
    school: tenant,
    summaries: [summary],
  });

  const single = inputs[0];
  if (!single) {
    return NextResponse.json({ error: "Unable to render result card." }, { status: 404 });
  }
  single.totalClassStudents = Math.max(1, (peerSummaries ?? []).length);

  const pdfBytes = await generateResultCardsPdfBytes([single]);
  const download = request.nextUrl.searchParams.get("download") === "1";
  const safeStudent = single.admissionNo.replace(/[^A-Za-z0-9_-]/g, "_");

  return new NextResponse(Buffer.from(pdfBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="ResultCard_${safeStudent}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}

