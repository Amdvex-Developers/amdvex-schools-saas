import { NextResponse, type NextRequest } from "next/server";
import { getSessionUser, getUserProfile } from "@/lib/auth/dal";
import { hasSupabaseEnv } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isValidTenantSlug, RESERVED_SUBDOMAINS } from "@/lib/tenant/host";

export async function GET(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { available: false, reason: "Authentication required." },
      { status: 401 }
    );
  }

  const profile = await getUserProfile(user.id);
  if (!profile?.is_super_admin) {
    return NextResponse.json(
      { available: false, reason: "Super Admin access required." },
      { status: 403 }
    );
  }

  const rawSlug = request.nextUrl.searchParams.get("slug") ?? "";
  const slug = rawSlug.trim().toLowerCase();

  if (RESERVED_SUBDOMAINS.has(slug)) {
    return NextResponse.json({
      available: false,
      slug,
      reason: `"${slug}" is reserved for platform infrastructure.`,
    });
  }

  if (!isValidTenantSlug(slug)) {
    return NextResponse.json({
      available: false,
      slug,
      reason:
        "Use 3–50 lowercase letters, numbers, or hyphens (cannot start or end with a hyphen).",
    });
  }

  if (!hasSupabaseEnv()) {
    return NextResponse.json({ available: true, slug });
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("get_public_tenant_branding", {
    p_slug: slug,
  });

  if (error) {
    return NextResponse.json(
      {
        available: false,
        slug,
        reason: "Unable to verify subdomain availability right now.",
      },
      { status: 503 }
    );
  }

  const taken = Array.isArray(data) && data.length > 0;
  return NextResponse.json({
    available: !taken,
    slug,
    reason: taken ? `Subdomain "${slug}" is already claimed.` : undefined,
  });
}

