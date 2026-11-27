import "server-only";
import { headers } from "next/headers";
import { getAppDomainConfig } from "@/lib/env";
import {
  normalizeHostWithPort,
  stripPort,
  supportsWildcardSubdomains,
} from "@/lib/tenant/host";

export interface RequestOriginInfo {
  activeHost: string;
  configuredRootDomain: string;
  protocol: "http" | "https";
  useSubdomains: boolean;
}

/**
 * Resolves the live request host/protocol safely on Vercel, custom domains, and localhost,
 * never falling back to stale `localhost:3000` URLs when hosted on a public origin.
 */
export async function getRequestOriginInfo(): Promise<RequestOriginInfo> {
  const headerStore = await headers();
  const { rootDomain, protocol: fallbackProtocol } = getAppDomainConfig();

  const rawHost =
    headerStore.get("x-forwarded-host") ?? headerStore.get("host") ?? "";
  const vercelFallback =
    process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL || "";

  const activeHost =
    normalizeHostWithPort(rawHost) ||
    normalizeHostWithPort(vercelFallback) ||
    normalizeHostWithPort(rootDomain) ||
    "localhost:3000";

  const protoHeader = (headerStore.get("x-forwarded-proto") ?? "")
    .split(",")[0]
    ?.trim()
    .toLowerCase();

  const activeHostname = stripPort(activeHost);
  const protocol: "http" | "https" =
    protoHeader === "http" || protoHeader === "https"
      ? protoHeader
      : activeHostname === "localhost" ||
          activeHostname === "127.0.0.1" ||
          activeHostname === "[::1]" ||
          activeHostname.endsWith(".localhost")
        ? "http"
        : activeHostname.endsWith(".vercel.app")
          ? "https"
          : fallbackProtocol;

  const useSubdomains = supportsWildcardSubdomains(activeHost, rootDomain);

  return {
    activeHost,
    configuredRootDomain: rootDomain,
    protocol,
    useSubdomains,
  };
}

/**
 * Returns `""` when serving under `<slug>.domain` subdomain routing (where proxy.ts
 * rewrites `/` paths internally), or `"/tenant/<slug>"` when accessed via path routing.
 */
export async function getTenantBasePath(slug: string): Promise<string> {
  const headerStore = await headers();
  const routingMode = headerStore.get("x-tenant-routing");
  const headerSlug = headerStore.get("x-tenant-slug")?.toLowerCase();
  const normalizedSlug = slug.trim().toLowerCase();

  if (routingMode === "subdomain" || headerSlug === normalizedSlug) {
    return "";
  }

  return `/tenant/${normalizedSlug}`;
}

