export const RESERVED_SUBDOMAINS = new Set([
  "www",
  "app",
  "api",
  "admin",
  "super-admin",
  "broker",
  "onboarding",
  "login",
  "unauthorized",
  "auth",
  "verify",
  "static",
  "cdn",
  "mail",
  "support",
  "billing",
  "docs",
  "status",
]);

const SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,48}[a-z0-9])$/;

export function isValidTenantSlug(slug: string): boolean {
  const normalized = slug.trim().toLowerCase();
  return SLUG_REGEX.test(normalized) && !RESERVED_SUBDOMAINS.has(normalized);
}

export function stripPort(host: string): string {
  const first = host.split(",")[0] ?? host;
  const lower = first.trim().toLowerCase();
  // Handle IPv6 brackets or host:port
  if (lower.startsWith("[")) {
    const end = lower.indexOf("]");
    return end !== -1 ? lower.slice(0, end + 1) : lower;
  }
  return lower.split(":")[0] ?? lower;
}

export function normalizeHostWithPort(host: string | null | undefined): string {
  if (!host) return "";
  const first = host.split(",")[0] ?? host;
  return first.trim().toLowerCase();
}

export function isLocalOrPreviewHost(host: string | null | undefined): boolean {
  const hostname = stripPort(host || "");
  return (
    !hostname ||
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "[::1]" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".vercel.app")
  );
}

/**
 * Returns true only when wildcard `<slug>.<rootDomain>` DNS routing is viable
 * (e.g. a real custom domain configured in NEXT_PUBLIC_ROOT_DOMAIN matching the active request host).
 * On `.vercel.app` preview/production domains or `localhost`, path-based `/tenant/<slug>` URLs work reliably.
 */
export function supportsWildcardSubdomains(
  activeHost: string | null | undefined,
  configuredRootDomain = "localhost:3000"
): boolean {
  const activeHostname = stripPort(activeHost || "");
  const rootHostname = stripPort(configuredRootDomain || "");

  if (isLocalOrPreviewHost(activeHostname) || isLocalOrPreviewHost(rootHostname)) {
    return false;
  }

  return (
    activeHostname === rootHostname ||
    activeHostname === `www.${rootHostname}` ||
    activeHostname.endsWith(`.${rootHostname}`)
  );
}

export function getTenantBasePathFromPathname(pathname: string): string {
  const match = pathname.match(/^\/tenant\/([a-z0-9-]+)(?:\/|$)/i);
  if (!match?.[1]) return "";
  return `/tenant/${match[1].toLowerCase()}`;
}

export function toTenantHref(subPath: string, basePath: string): string {
  if (!subPath) return basePath || "/";
  if (subPath.startsWith("#")) return subPath;

  const normalizedSub = subPath.startsWith("/") ? subPath : `/${subPath}`;
  if (!basePath) return normalizedSub;

  const normalizedBase = basePath.startsWith("/") ? basePath : `/${basePath}`;
  if (
    normalizedSub === normalizedBase ||
    normalizedSub.startsWith(`${normalizedBase}/`) ||
    normalizedSub.startsWith(`${normalizedBase}?`) ||
    normalizedSub.startsWith(`${normalizedBase}#`)
  ) {
    return normalizedSub;
  }

  if (normalizedSub === "/") return normalizedBase;
  return `${normalizedBase}${normalizedSub}`;
}

export function buildTenantPortalEntryUrl(params: {
  slug: string;
  path?: string;
  activeHost?: string | null;
  configuredRootDomain?: string;
  protocol?: "http" | "https";
}): string {
  const normalizedSlug = params.slug.trim().toLowerCase();
  const normalizedPath = !params.path
    ? "/"
    : params.path.startsWith("/")
      ? params.path
      : `/${params.path}`;
  const configuredRoot = normalizeHostWithPort(
    params.configuredRootDomain || "localhost:3000"
  );
  const activeHost = normalizeHostWithPort(params.activeHost) || configuredRoot;
  const protocol = params.protocol || "https";

  if (supportsWildcardSubdomains(activeHost, configuredRoot)) {
    return buildTenantUrl(normalizedSlug, normalizedPath, configuredRoot, protocol);
  }

  const suffix = normalizedPath === "/" ? "" : normalizedPath;
  if (!activeHost) {
    return `/tenant/${normalizedSlug}${suffix}`;
  }
  return `${protocol}://${activeHost}/tenant/${normalizedSlug}${suffix}`;
}

export function formatTenantDisplayHost(params: {
  slug: string;
  activeHost?: string | null;
  configuredRootDomain?: string;
  useSubdomains?: boolean;
}): string {
  const slug = params.slug.trim().toLowerCase();
  const root = normalizeHostWithPort(
    params.configuredRootDomain || "localhost:3000"
  );
  const active = normalizeHostWithPort(params.activeHost) || root;

  if (params.useSubdomains) {
    return `${slug}.${root}`;
  }
  return `${active}/tenant/${slug}`;
}

export interface HostResolution {
  hostname: string;
  tenantSlug: string | null;
  isRootDomain: boolean;
}

/**
 * Resolves whether an incoming Host header belongs to the root SaaS domain
 * or a school subdomain (e.g., `beaconhouse.yourdomain.com` or `beaconhouse.localhost:3000`).
 */
export function resolveHostTenant(
  hostHeader: string | null | undefined,
  configuredRootDomain = "localhost:3000"
): HostResolution {
  const hostname = stripPort(hostHeader || configuredRootDomain);
  const rootHostname = stripPort(configuredRootDomain);

  if (
    !hostname ||
    hostname === rootHostname ||
    hostname === `www.${rootHostname}` ||
    hostname === "localhost" ||
    hostname === "127.0.0.1"
  ) {
    return {
      hostname,
      tenantSlug: null,
      isRootDomain: true,
    };
  }

  // Always support `<slug>.localhost` in local development regardless of configuredRootDomain
  if (hostname.endsWith(".localhost")) {
    const candidate = hostname.slice(0, -".localhost".length);
    if (candidate === "www") {
      return { hostname, tenantSlug: null, isRootDomain: true };
    }
    if (isValidTenantSlug(candidate)) {
      return { hostname, tenantSlug: candidate, isRootDomain: false };
    }
    return { hostname, tenantSlug: null, isRootDomain: true };
  }

  if (hostname.endsWith(`.${rootHostname}`)) {
    const candidate = hostname.slice(0, -(rootHostname.length + 1));
    if (candidate === "www") {
      return { hostname, tenantSlug: null, isRootDomain: true };
    }
    if (!candidate.includes(".") && isValidTenantSlug(candidate)) {
      return { hostname, tenantSlug: candidate, isRootDomain: false };
    }
  }

  return {
    hostname,
    tenantSlug: null,
    isRootDomain: true,
  };
}

export function buildTenantUrl(
  slug: string,
  path = "/",
  rootDomain = "localhost:3000",
  protocol: "http" | "https" = "http"
): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${protocol}://${slug.toLowerCase()}.${rootDomain}${normalizedPath}`;
}

export function buildRootUrl(
  path = "/",
  rootDomain = "localhost:3000",
  protocol: "http" | "https" = "http"
): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${protocol}://${rootDomain}${normalizedPath}`;
}

