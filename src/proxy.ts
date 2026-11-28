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
  const hasAuthCookie = request.cookies
    .getAll()
    .some((c) => c.name.includes("-auth-token"));

  if (hasSupabaseEnv() && hasAuthCookie) {
    const supabase = createServerClient(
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
    isAuthenticated = Boolean(!error && data?.claims?.sub);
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

  // Optimistic auth check for path-based school portal routes (`/tenant/<slug>/*`)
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
  }

  // Optimistic auth check for Super Admin, restricted Onboarding, and Broker Portals
  const isProtectedRootRoute =
    pathname === "/super-admin" ||
    pathname.startsWith("/super-admin/") ||
    pathname === "/onboarding" ||
    pathname.startsWith("/onboarding/") ||
    pathname === "/broker" ||
    pathname.startsWith("/broker/");

  if (hasSupabaseEnv() && isProtectedRootRoute && !isAuthenticated) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    return copyCookies(response, NextResponse.redirect(loginUrl));
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};

