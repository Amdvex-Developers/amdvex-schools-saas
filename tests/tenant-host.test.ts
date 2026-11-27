import { describe, expect, it } from "vitest";
import {
  buildRootUrl,
  buildTenantPortalEntryUrl,
  buildTenantUrl,
  formatTenantDisplayHost,
  getTenantBasePathFromPathname,
  isValidTenantSlug,
  resolveHostTenant,
  supportsWildcardSubdomains,
  toTenantHref,
} from "@/lib/tenant/host";

describe("Tenant Subdomain Host Resolution", () => {
  it("resolves root domains without tenant slug", () => {
    expect(resolveHostTenant("localhost:3000", "localhost:3000")).toEqual({
      hostname: "localhost",
      tenantSlug: null,
      isRootDomain: true,
    });
    expect(resolveHostTenant("www.amdvex.pk", "amdvex.pk")).toEqual({
      hostname: "www.amdvex.pk",
      tenantSlug: null,
      isRootDomain: true,
    });
    expect(resolveHostTenant("amdvex.pk", "amdvex.pk")).toEqual({
      hostname: "amdvex.pk",
      tenantSlug: null,
      isRootDomain: true,
    });
  });

  it("extracts tenant slug from localhost and production subdomains", () => {
    expect(
      resolveHostTenant("al-noor.localhost:3000", "localhost:3000")
    ).toEqual({
      hostname: "al-noor.localhost",
      tenantSlug: "al-noor",
      isRootDomain: false,
    });

    expect(
      resolveHostTenant("beaconhouse-lhr.amdvex.pk", "amdvex.pk")
    ).toEqual({
      hostname: "beaconhouse-lhr.amdvex.pk",
      tenantSlug: "beaconhouse-lhr",
      isRootDomain: false,
    });
  });

  it("rejects reserved subdomains and nested multi-level subdomains", () => {
    expect(isValidTenantSlug("super-admin")).toBe(false);
    expect(isValidTenantSlug("www")).toBe(false);
    expect(isValidTenantSlug("api")).toBe(false);
    expect(isValidTenantSlug("al-noor-campus")).toBe(true);

    expect(
      resolveHostTenant("super-admin.amdvex.pk", "amdvex.pk").tenantSlug
    ).toBeNull();
    expect(
      resolveHostTenant("a.b.amdvex.pk", "amdvex.pk").tenantSlug
    ).toBeNull();
  });

  it("builds tenant and root URLs consistently", () => {
    expect(buildTenantUrl("Iqra", "/login", "amdvex.pk", "https")).toBe(
      "https://iqra.amdvex.pk/login"
    );
    expect(buildRootUrl("/super-admin", "localhost:3000", "http")).toBe(
      "http://localhost:3000/super-admin"
    );
  });

  it("uses path-based portal URLs on Vercel preview/production and localhost while keeping subdomains on custom domains", () => {
    expect(
      supportsWildcardSubdomains("amdvex-schools-saas.vercel.app", "localhost:3000")
    ).toBe(false);
    expect(
      supportsWildcardSubdomains(
        "amdvex-schools-saas.vercel.app",
        "amdvex-schools-saas.vercel.app"
      )
    ).toBe(false);
    expect(supportsWildcardSubdomains("localhost:3000", "localhost:3000")).toBe(
      false
    );
    expect(supportsWildcardSubdomains("amdvex.pk", "amdvex.pk")).toBe(true);

    expect(
      buildTenantPortalEntryUrl({
        slug: "digital-skill-spot",
        path: "/login",
        activeHost: "amdvex-schools-saas.vercel.app",
        configuredRootDomain: "localhost:3000",
        protocol: "https",
      })
    ).toBe("https://amdvex-schools-saas.vercel.app/tenant/digital-skill-spot/login");

    expect(
      buildTenantPortalEntryUrl({
        slug: "digital-skill-spot",
        path: "/login",
        activeHost: "localhost:3000",
        configuredRootDomain: "localhost:3000",
        protocol: "http",
      })
    ).toBe("http://localhost:3000/tenant/digital-skill-spot/login");

    expect(
      buildTenantPortalEntryUrl({
        slug: "digital-skill-spot",
        path: "/login",
        activeHost: "amdvex.pk",
        configuredRootDomain: "amdvex.pk",
        protocol: "https",
      })
    ).toBe("https://digital-skill-spot.amdvex.pk/login");

    expect(
      formatTenantDisplayHost({
        slug: "digital-skill-spot",
        activeHost: "amdvex-schools-saas.vercel.app",
        useSubdomains: false,
      })
    ).toBe("amdvex-schools-saas.vercel.app/tenant/digital-skill-spot");
  });

  it("resolves tenant hrefs cleanly for both path and subdomain modes without double-prefixing", () => {
    expect(getTenantBasePathFromPathname("/tenant/al-noor/admin")).toBe(
      "/tenant/al-noor"
    );
    expect(getTenantBasePathFromPathname("/admin")).toBe("");

    expect(toTenantHref("/admin", "/tenant/al-noor")).toBe(
      "/tenant/al-noor/admin"
    );
    expect(toTenantHref("/parent", "/tenant/al-noor")).toBe(
      "/tenant/al-noor/parent"
    );
    expect(toTenantHref("/accountant", "/tenant/al-noor")).toBe(
      "/tenant/al-noor/accountant"
    );
    expect(toTenantHref("/teacher", "/tenant/al-noor")).toBe(
      "/tenant/al-noor/teacher"
    );
    expect(toTenantHref("/tenant/al-noor/admin", "/tenant/al-noor")).toBe(
      "/tenant/al-noor/admin"
    );
    expect(toTenantHref("/", "/tenant/al-noor")).toBe("/tenant/al-noor");
    expect(toTenantHref("/admin", "")).toBe("/admin");
  });
});

