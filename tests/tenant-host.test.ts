import { describe, expect, it } from "vitest";
import {
  buildRootUrl,
  buildTenantUrl,
  isValidTenantSlug,
  resolveHostTenant,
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
});

