import { NextResponse, type NextRequest } from "next/server";
import {
  getAppDomainConfig,
  getCommsProviderEnv,
  hasR2Env,
  hasSupabaseEnv,
} from "@/lib/env";
import { resolveHostTenant } from "@/lib/tenant/host";

export async function GET(request: NextRequest) {
  const { rootDomain } = getAppDomainConfig();
  const commsEnv = getCommsProviderEnv();
  const host =
    request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const resolution = resolveHostTenant(host, rootDomain);

  return NextResponse.json({
    ok: true,
    service: "amdvex-school-saas",
    tenantSlug: resolution.tenantSlug,
    isRootDomain: resolution.isRootDomain,
    integrations: {
      supabaseConfigured: hasSupabaseEnv(),
      r2Configured: hasR2Env(),
      smsGatewayConfigured: commsEnv.smsConfigured,
      whatsappGatewayConfigured: commsEnv.whatsappConfigured,
    },
    timestamp: new Date().toISOString(),
  });
}

