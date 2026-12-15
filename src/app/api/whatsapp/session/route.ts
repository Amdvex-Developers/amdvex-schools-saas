import { NextResponse, type NextRequest } from "next/server";
import { getSessionUser, getTenantMembershipForUser, getUserProfile } from "@/lib/auth/dal";
import {
  connectTenantWhatsAppSession,
  disconnectTenantWhatsAppSession,
  getTenantWhatsAppSessionStatus,
  sendViaTenantWhatsAppGateway,
} from "@/lib/comms/whatsapp-gateway";
import { normalizePkPhone } from "@/lib/pk-format";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";
import { hasServiceRoleEnv } from "@/lib/env";
import { getTenantBySlug } from "@/lib/tenant/context";

async function authorizeTenantWhatsAppAdmin(slug: string | null) {
  if (!slug) {
    return {
      error: NextResponse.json({ error: "Campus slug is required." }, { status: 400 }),
    };
  }

  const user = await getSessionUser();
  if (!user) {
    return {
      error: NextResponse.json({ error: "Authentication required." }, { status: 401 }),
    };
  }

  const [tenant, profile] = await Promise.all([
    getTenantBySlug(slug),
    getUserProfile(user.id),
  ]);

  if (!tenant) {
    return {
      error: NextResponse.json({ error: "School campus not found." }, { status: 404 }),
    };
  }

  if (!profile?.is_super_admin) {
    const membership = await getTenantMembershipForUser(tenant.id, user.id);
    if (!membership || membership.role !== "school_admin") {
      return {
        error: NextResponse.json(
          { error: "Only School Admin can manage WhatsApp sessions." },
          { status: 403 }
        ),
      };
    }
  }

  return { user, tenant };
}

export async function GET(request: NextRequest) {
  const slug = request.nextUrl.searchParams.get("slug");
  const auth = await authorizeTenantWhatsAppAdmin(slug);
  if ("error" in auth && auth.error) return auth.error;

  const statusPayload = await getTenantWhatsAppSessionStatus(auth.tenant.id);
  return NextResponse.json(statusPayload);
}

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as {
    slug?: string;
    action?: "connect" | "disconnect" | "test";
    phone?: string;
    message?: string;
  };

  const auth = await authorizeTenantWhatsAppAdmin(body.slug ?? null);
  if ("error" in auth && auth.error) return auth.error;

  const action = body.action || "connect";

  if (action === "disconnect") {
    const res = await disconnectTenantWhatsAppSession(auth.tenant.id);
    return NextResponse.json(res);
  }

  if (action === "test") {
    const rawPhone = String(body.phone ?? "").trim();
    const normalizedPhone = normalizePkPhone(rawPhone);
    if (!normalizedPhone) {
      return NextResponse.json(
        { success: false, error: "Enter a valid Pakistani mobile number (e.g. 0300-1234567)." },
        { status: 400 }
      );
    }

    const messageText =
      String(body.message ?? "").trim() ||
      `Assalam-o-Alaikum! Test automated WhatsApp alert from ${auth.tenant.name}.`;

    const res = await sendViaTenantWhatsAppGateway({
      tenantId: auth.tenant.id,
      phone: normalizedPhone,
      message: messageText,
    });

    const dbClient = hasServiceRoleEnv()
      ? createSupabaseAdminClient()
      : await createSupabaseServerClient();

    await dbClient.from("notification_logs").insert({
      tenant_id: auth.tenant.id,
      event_type: "bulk_announcement",
      channel: "whatsapp",
      recipient_phone: normalizedPhone,
      recipient_name: "QR WhatsApp Test Recipient",
      rendered_body: messageText,
      status: res.success ? "sent" : "failed",
      provider_message_id: res.messageId,
      credits_used: 0,
      error_message: res.error,
      sent_by: auth.user.id,
      sent_at: res.success ? new Date().toISOString() : null,
    });

    await dbClient
      .from("tenant_whatsapp_configs")
      .upsert(
        {
          tenant_id: auth.tenant.id,
          last_test_status: res.success ? "sent" : "failed",
          last_test_error: res.error,
          updated_by: auth.user.id,
        },
        { onConflict: "tenant_id" }
      );

    return NextResponse.json(res, { status: res.success ? 200 : 502 });
  }

  const res = await connectTenantWhatsAppSession(auth.tenant.id);
  return NextResponse.json(res);
}
