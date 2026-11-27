import { NextResponse, type NextRequest } from "next/server";
import { getSessionUser, getTenantMembershipForUser } from "@/lib/auth/dal";
import { getReportCsvPayload } from "@/lib/comms/queries";
import {
  REPORT_EXPORT_TYPES,
  type ReportExportType,
} from "@/lib/comms/schemas";
import { getAppDomainConfig, hasSupabaseEnv } from "@/lib/env";
import { getTenantBySlug } from "@/lib/tenant/context";
import { resolveHostTenant } from "@/lib/tenant/host";
import { evaluateSubscriptionStatus } from "@/lib/tenant/subscription";
import { getUserProfile } from "@/lib/auth/dal";

export async function GET(request: NextRequest) {
  if (!hasSupabaseEnv()) {
    return NextResponse.json(
      { error: "Supabase credentials are not configured." },
      { status: 503 }
    );
  }

  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  const reportTypeParam = request.nextUrl.searchParams.get("type") || "";
  if (
    !REPORT_EXPORT_TYPES.includes(reportTypeParam as ReportExportType)
  ) {
    return NextResponse.json(
      { error: "Unsupported report export type." },
      { status: 400 }
    );
  }
  const reportType = reportTypeParam as ReportExportType;

  const hostHeader =
    request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const { rootDomain } = getAppDomainConfig();
  const { tenantSlug: hostSlug } = resolveHostTenant(hostHeader, rootDomain);
  const requestedSlug =
    request.nextUrl.searchParams.get("slug")?.trim().toLowerCase() ||
    hostSlug;

  if (!requestedSlug) {
    return NextResponse.json(
      { error: "Campus slug could not be determined." },
      { status: 400 }
    );
  }

  const tenant = await getTenantBySlug(requestedSlug);
  if (!tenant) {
    return NextResponse.json(
      { error: "School workspace not found." },
      { status: 404 }
    );
  }

  const [profile, membership] = await Promise.all([
    getUserProfile(user.id),
    getTenantMembershipForUser(tenant.id, user.id),
  ]);

  if (!profile || !membership || membership.role !== "school_admin") {
    return NextResponse.json(
      { error: "Principal / School Admin role required for CSV exports." },
      { status: 403 }
    );
  }

  const subscription = evaluateSubscriptionStatus(tenant);
  const ctx = {
    userId: user.id,
    email: user.email ?? null,
    profile,
    tenant,
    membership,
    subscription,
  };

  const { csv, filename } = await getReportCsvPayload(ctx, reportType);

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}

