import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { getAppDomainConfig, hasSupabaseEnv } from "@/lib/env";
import { resolveHostTenant, stripPort } from "@/lib/tenant/host";

const TENANT_PROTECTED_PREFIXES = [
  "/dashboard",
  "/admin",
  "/accountant",
  "/teacher",
  "/parent",
  "/subscription-locked",
];

function copyCookies(source: NextResponse, target: NextResponse) {
  for (const cookie of source.cookies.getAll()) {
    target.cookies.set(cookie);
  }
  return target;
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const hostHeader =
    request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const { rootDomain } = getAppDomainConfig();
  const { tenantSlug } = resolveHostTenant(hostHeader, rootDomain);

  const buildForwardHeaders = () => {
    const h = new Headers(request.headers);
    h.set("x-pathname", pathname);
    h.set("x-root-domain", rootDomain);
    if (tenantSlug) {
      h.set("x-tenant-slug", tenantSlug);
      h.set("x-tenant-routing", "subdomain");
    } else {
      h.delete("x-tenant-slug");
      h.set("x-tenant-routing", "path");
    }
    return h;
  };

  let response = NextResponse.next({
    request: {
      headers: buildForwardHeaders(),
    },
  });

  let isAuthenticated = false;
  let userId: string | null = null;
  let jwtRole: string | null = null;
  let supabase: ReturnType<typeof createServerClient> | null = null;
  const hasAuthCookie = request.cookies
    .getAll()
    .some((c) => c.name.includes("-auth-token"));

  if (hasSupabaseEnv() && hasAuthCookie) {
    supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value }) =>
              request.cookies.set(name, value)
            );
            response = NextResponse.next({
              request: {
                headers: buildForwardHeaders(),
              },
            });
            cookiesToSet.forEach(({ name, value, options }) =>
              response.cookies.set(name, value, options)
            );
          },
        },
      }
    );

    const { data, error } = await supabase.auth.getClaims();
    const sub = data?.claims?.sub;
    isAuthenticated = Boolean(!error && typeof sub === "string" && sub);
    if (isAuthenticated && typeof sub === "string") {
      userId = sub;
      const appMeta = (
        data?.claims as { app_metadata?: Record<string, unknown> } | undefined
      )?.app_metadata;
      jwtRole = typeof appMeta?.role === "string" ? appMeta.role : null;
    }
  }

  let cachedAccess:
    | {
        isSuperAdmin: boolean;
        profileRole: string | null;
        isActiveBroker: boolean;
      }
    | null
    | undefined;

  async function getMiddlewareAccess() {
    if (cachedAccess !== undefined) return cachedAccess;
    if (!supabase || !userId) {
      cachedAccess = null;
      return cachedAccess;
    }
    const [{ data: profileRow, error: profileErr }, { data: brokerRow }] =
      await Promise.all([
        supabase
          .from("profiles")
          .select("is_super_admin, role")
          .eq("id", userId)
          .maybeSingle(),
        supabase
          .from("brokers")
          .select("status")
          .eq("user_id", userId)
          .maybeSingle(),
      ]);

    if (profileErr) {
      cachedAccess = null;
      return cachedAccess;
    }

    cachedAccess = {
      isSuperAdmin: Boolean(profileRow?.is_super_admin),
      profileRole:
        typeof profileRow?.role === "string" ? profileRow.role : null,
      isActiveBroker: brokerRow?.status === "active",
    };
    return cachedAccess;
  }

  // --------------------------------------------------------------------------
  // 1. School Subdomain Routing (`schoolname.yourdomain.com`)
  // --------------------------------------------------------------------------
  if (tenantSlug) {
    // Platform routes (API webhooks, QR certificate verification) pass through
    if (pathname.startsWith("/api/") || pathname.startsWith("/verify/")) {
      return response;
    }

    // Super Admin, Onboarding & Broker portals are strictly restricted to the root domain
    if (
      pathname.startsWith("/super-admin") ||
      pathname.startsWith("/onboarding") ||
      pathname.startsWith("/broker")
    ) {
      return copyCookies(
        response,
        NextResponse.redirect(new URL("/unauthorized", request.url))
      );
    }

    // Optimistic auth check on protected school routes
    const isProtectedTenantRoute = TENANT_PROTECTED_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
    );

    if (hasSupabaseEnv() && isProtectedTenantRoute && !isAuthenticated) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", `${pathname}${search}`);
      return copyCookies(response, NextResponse.redirect(loginUrl));
    }

    // Block partner brokers from accessing any school subdomain workspace
    if (
      hasSupabaseEnv() &&
      isAuthenticated &&
      pathname !== "/unauthorized" &&
      pathname !== "/login"
    ) {
      if (jwtRole === "broker") {
        return copyCookies(
          response,
          NextResponse.redirect(new URL("/unauthorized", request.url))
        );
      }
      if (isProtectedTenantRoute) {
        const access = await getMiddlewareAccess();
        if (access && !access.isSuperAdmin && access.profileRole === "broker") {
          return copyCookies(
            response,
            NextResponse.redirect(new URL("/unauthorized", request.url))
          );
        }
      }
    }

    // Avoid double-prefixing if path already starts with /tenant/<slug>
    const internalBase = `/tenant/${tenantSlug}`;
    const rewritePathname =
      pathname === internalBase || pathname.startsWith(`${internalBase}/`)
        ? pathname
        : `${internalBase}${pathname === "/" ? "" : pathname}`;

    const rewriteUrl = request.nextUrl.clone();
    rewriteUrl.pathname = rewritePathname;

    const rewritten = NextResponse.rewrite(rewriteUrl, {
      request: {
        headers: buildForwardHeaders(),
      },
    });
    return copyCookies(response, rewritten);
  }

  // --------------------------------------------------------------------------
  // 2. Root Domain Routing (`yourdomain.com` / `localhost:3000` / Vercel)
  // --------------------------------------------------------------------------
  // Prevent external access to internal `/tenant/*` rewrite target when running on
  // a custom wildcard production domain, while keeping Vercel `.vercel.app` preview URLs usable.
  const hostHostname = stripPort(hostHeader || rootDomain);
  const isPreviewHost =
    hostHostname === "localhost" ||
    hostHostname === "127.0.0.1" ||
    hostHostname.endsWith(".vercel.app");

  if (
    process.env.NODE_ENV === "production" &&
    !isPreviewHost &&
    (pathname === "/tenant" || pathname.startsWith("/tenant/"))
  ) {
    return copyCookies(
      response,
      NextResponse.redirect(new URL("/", request.url))
    );
  }

  // Optimistic auth & broker-block check for path-based school portal routes (`/tenant/<slug>/*`)
  const pathTenantMatch = pathname.match(/^\/tenant\/([a-z0-9-]+)(\/.*)?$/i);
  if (pathTenantMatch?.[1]) {
    const subPath = pathTenantMatch[2] || "/";
    const isProtectedPathTenantRoute = TENANT_PROTECTED_PREFIXES.some(
      (prefix) => subPath === prefix || subPath.startsWith(`${prefix}/`)
    );

    if (hasSupabaseEnv() && isProtectedPathTenantRoute && !isAuthenticated) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", `${pathname}${search}`);
      return copyCookies(response, NextResponse.redirect(loginUrl));
    }

    if (
      hasSupabaseEnv() &&
      isAuthenticated &&
      subPath !== "/unauthorized" &&
      subPath !== "/login"
    ) {
      if (jwtRole === "broker") {
        return copyCookies(
          response,
          NextResponse.redirect(new URL("/unauthorized", request.url))
        );
      }
      if (isProtectedPathTenantRoute) {
        const access = await getMiddlewareAccess();
        if (access && !access.isSuperAdmin && access.profileRole === "broker") {
          return copyCookies(
            response,
            NextResponse.redirect(new URL("/unauthorized", request.url))
          );
        }
      }
    }
  }

  // Optimistic auth check & role enforcement for Super Admin, Onboarding, and Broker Portals
  const isSuperAdminOrOnboardingRoute =
    pathname === "/super-admin" ||
    pathname.startsWith("/super-admin/") ||
    pathname === "/onboarding" ||
    pathname.startsWith("/onboarding/");
  const isBrokerRoute =
    pathname === "/broker" || pathname.startsWith("/broker/");

  if (
    hasSupabaseEnv() &&
    (isSuperAdminOrOnboardingRoute || isBrokerRoute) &&
    !isAuthenticated
  ) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    return copyCookies(response, NextResponse.redirect(loginUrl));
  }

  if (hasSupabaseEnv() && isAuthenticated && isSuperAdminOrOnboardingRoute) {
    if (jwtRole === "broker") {
      return copyCookies(
        response,
        NextResponse.redirect(new URL("/unauthorized", request.url))
      );
    }
    const access = await getMiddlewareAccess();
    if (access && !access.isSuperAdmin) {
      return copyCookies(
        response,
        NextResponse.redirect(new URL("/unauthorized", request.url))
      );
    }
  }

  if (hasSupabaseEnv() && isAuthenticated && isBrokerRoute) {
    const access = await getMiddlewareAccess();
    if (access && !access.isSuperAdmin && !access.isActiveBroker) {
      return copyCookies(
        response,
        NextResponse.redirect(new URL("/unauthorized", request.url))
      );
    }
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};

