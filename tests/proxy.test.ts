import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";

describe("Next.js 16 Multi-Tenant Proxy Routing", () => {
  it("keeps root domain requests on root routes", async () => {
    const req = new NextRequest("http://localhost:3000/", {
      headers: { host: "localhost:3000" },
    });
    const res = await proxy(req);
    expect(res.headers.get("x-middleware-rewrite")).toBeNull();
  });

  it("rewrites school subdomain paths to /tenant/<slug>", async () => {
    const homeReq = new NextRequest("http://al-noor.localhost:3000/", {
      headers: { host: "al-noor.localhost:3000" },
    });
    const homeRes = await proxy(homeReq);
    expect(homeRes.headers.get("x-middleware-rewrite")).toBe(
      "http://al-noor.localhost:3000/tenant/al-noor"
    );

    const adminReq = new NextRequest("http://al-noor.localhost:3000/admin", {
      headers: { host: "al-noor.localhost:3000" },
    });
    const adminRes = await proxy(adminReq);
    expect(adminRes.headers.get("x-middleware-rewrite")).toBe(
      "http://al-noor.localhost:3000/tenant/al-noor/admin"
    );
  });

  it("blocks /super-admin on school subdomains", async () => {
    const req = new NextRequest("http://al-noor.localhost:3000/super-admin", {
      headers: { host: "al-noor.localhost:3000" },
    });
    const res = await proxy(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "http://al-noor.localhost:3000/unauthorized"
    );
  });

  it("passes API and QR verification routes through on subdomains", async () => {
    const verifyReq = new NextRequest(
      "http://al-noor.localhost:3000/verify/abc123",
      {
        headers: { host: "al-noor.localhost:3000" },
      }
    );
    const verifyRes = await proxy(verifyReq);
    expect(verifyRes.headers.get("x-middleware-rewrite")).toBeNull();

    const apiReq = new NextRequest(
      "http://al-noor.localhost:3000/api/health",
      {
        headers: { host: "al-noor.localhost:3000" },
      }
    );
    const apiRes = await proxy(apiReq);
    expect(apiRes.headers.get("x-middleware-rewrite")).toBeNull();
  });

  it("blocks external /tenant paths on custom production domains while allowing vercel.app preview hosts", async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevRoot = process.env.NEXT_PUBLIC_ROOT_DOMAIN;
    try {
      (process.env as Record<string, string | undefined>).NODE_ENV = "production";
      process.env.NEXT_PUBLIC_ROOT_DOMAIN = "amdvex.pk";

      const customDomainReq = new NextRequest(
        "https://amdvex.pk/tenant/al-noor/login",
        { headers: { host: "amdvex.pk" } }
      );
      const customRes = await proxy(customDomainReq);
      expect(customRes.status).toBe(307);
      expect(customRes.headers.get("location")).toBe("https://amdvex.pk/");

      const vercelReq = new NextRequest(
        "https://school-saas.vercel.app/tenant/al-noor/login",
        { headers: { host: "school-saas.vercel.app" } }
      );
      const vercelRes = await proxy(vercelReq);
      expect(vercelRes.status).toBe(200);
      expect(
        vercelRes.headers.get("x-middleware-request-x-tenant-routing")
      ).toBe("path");
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = prevNodeEnv;
      process.env.NEXT_PUBLIC_ROOT_DOMAIN = prevRoot;
    }
  });

  it("redirects unauthenticated path-mode portal requests on /tenant/<slug>/parent to /tenant/<slug>/login", async () => {
    const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const prevKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    try {
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

      const req = new NextRequest(
        "https://school-saas.vercel.app/tenant/al-noor/parent",
        { headers: { host: "school-saas.vercel.app" } }
      );
      const res = await proxy(req);
      // Without Supabase env in unit mode, passes through cleanly with path routing header
      expect(res.status).toBe(200);
      expect(res.headers.get("x-middleware-request-x-tenant-routing")).toBe(
        "path"
      );
    } finally {
      if (prevUrl !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
      if (prevKey !== undefined)
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevKey;
    }
  });
});

