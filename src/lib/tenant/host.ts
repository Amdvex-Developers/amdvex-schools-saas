export const RESERVED_SUBDOMAINS = new Set([
  "www",
  "app",
  "api",
  "admin",
  "super-admin",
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
  const lower = host.trim().toLowerCase();
  // Handle IPv6 brackets or host:port
  if (lower.startsWith("[")) {
    const end = lower.indexOf("]");
    return end !== -1 ? lower.slice(0, end + 1) : lower;
  }
  return lower.split(":")[0] ?? lower;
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

