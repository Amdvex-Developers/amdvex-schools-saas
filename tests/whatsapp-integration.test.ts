import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  decryptSecret,
  encryptSecret,
  maskSecretTail,
} from "../src/lib/comms/crypto";
import { dispatchViaCommsProvider } from "../src/lib/comms/provider";
import { SaveWhatsAppIntegrationSchema } from "../src/lib/comms/schemas";
import { OnboardingWithWhatsAppSchema } from "../src/lib/super-admin/schemas";

describe("Per-School Automated WhatsApp Integration", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("encrypts and decrypts school WhatsApp access tokens cleanly with AES-256-GCM", () => {
    const token = "EAAG-meta-permanent-school-token-9876";
    const encrypted = encryptSecret(token);

    expect(encrypted.startsWith("v1:")).toBe(true);
    expect(encrypted).not.toContain("EAAG");
    expect(decryptSecret(encrypted)).toBe(token);
    expect(maskSecretTail(token)).toBe("9876");

    // Tampered ciphertext safely fails to decrypt
    const tampered = `${encrypted.slice(0, -4)}0000`;
    expect(decryptSecret(tampered)).toBeNull();
  });

  it("validates Meta Cloud API, Custom Gateway Bridge, and Onboarding WhatsApp payloads", () => {
    expect(
      SaveWhatsAppIntegrationSchema.safeParse({
        providerMode: "meta_cloud_api",
        whatsappPhoneNumber: "0300-1234567",
        metaPhoneNumberId: "549201928374651",
        accessToken: "EAAG123456",
        autoSendEnabled: true,
      }).success
    ).toBe(true);

    // Missing token and no existing saved token rejects Meta mode
    expect(
      SaveWhatsAppIntegrationSchema.safeParse({
        providerMode: "meta_cloud_api",
        whatsappPhoneNumber: "0300-1234567",
        metaPhoneNumberId: "549201928374651",
        hasExistingToken: false,
      }).success
    ).toBe(false);

    expect(
      SaveWhatsAppIntegrationSchema.safeParse({
        providerMode: "custom_gateway",
        whatsappPhoneNumber: "0300-1234567",
        customGatewayUrl: "https://wa-bridge.school.pk/send",
        autoSendEnabled: true,
      }).success
    ).toBe(true);

    expect(
      OnboardingWithWhatsAppSchema.safeParse({
        planId: "growth",
        schoolName: "Iqra Campus Lahore",
        slug: "iqra-lahore",
        city: "Lahore",
        province: "Punjab",
        schoolPhone: "0300-1234567",
        schoolEmail: "info@iqra.edu.pk",
        shiftsEnabled: ["morning"],
        principalName: "Prof Ahmed",
        principalEmail: "ahmed@iqra.edu.pk",
        principalPhone: "0321-7654321",
        principalPassword: "Password123!",
        whatsappProviderMode: "custom_gateway",
        whatsappPhoneNumber: "0300-7654321",
        whatsappCustomGatewayUrl: "https://wa.iqra.edu.pk/api/send",
        whatsappAutoSend: true,
      }).success
    ).toBe(true);
  });

  it("routes Meta Cloud API & Custom Bridge dispatches using the school's own credentials", async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({ messages: [{ id: "wamid.HBgM923001112233" }] }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const metaRes = await dispatchViaCommsProvider({
      logId: "11111111-1111-4111-8111-111111111111",
      channel: "whatsapp",
      recipientPhone: "0300-1112233",
      renderedBody: "Bilal marked Absent today.",
      tenantWhatsApp: {
        tenantId: "22222222-2222-4222-8222-222222222222",
        providerMode: "meta_cloud_api",
        whatsappPhoneNumber: "+923219998877",
        metaPhoneNumberId: "9988776655",
        metaWabaId: null,
        customGatewayUrl: null,
        accessToken: "meta-secret-token",
        autoSendEnabled: true,
        autoOnAbsent: true,
        autoOnChallan: true,
        autoOnReceipt: true,
        autoOnExamPublish: true,
        autoOnBirthday: true,
      },
    });

    expect(metaRes.status).toBe("sent");
    expect(metaRes.providerMessageId).toBe("wamid.HBgM923001112233");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://graph.facebook.com/v22.0/9988776655/messages",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: "Bearer meta-secret-token",
        }),
      })
    );

    const bridgeRes = await dispatchViaCommsProvider({
      logId: "33333333-3333-4333-8333-333333333333",
      channel: "whatsapp",
      recipientPhone: "0300-1112233",
      renderedBody: "Challan CHL-101 generated.",
      tenantWhatsApp: {
        tenantId: "22222222-2222-4222-8222-222222222222",
        tenantSlug: "al-noor",
        schoolName: "Al-Noor",
        providerMode: "custom_gateway",
        whatsappPhoneNumber: "+923219998877",
        metaPhoneNumberId: null,
        metaWabaId: null,
        customGatewayUrl: "https://bridge.alnoor.pk/send",
        accessToken: "bridge-key-123",
        autoSendEnabled: true,
        autoOnAbsent: true,
        autoOnChallan: true,
        autoOnReceipt: true,
        autoOnExamPublish: true,
        autoOnBirthday: true,
      },
    });

    expect(bridgeRes.status).toBe("delivered");
    expect(fetchMock).toHaveBeenLastCalledWith(
      "https://bridge.alnoor.pk/send",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: "Bearer bridge-key-123",
          "X-Api-Key": "bridge-key-123",
        }),
      })
    );
  });

  it("enforces strict RLS on migration 0007_tenant_whatsapp_integration.sql", () => {
    const sql = fs.readFileSync(
      path.resolve(
        process.cwd(),
        "supabase/migrations/0007_tenant_whatsapp_integration.sql"
      ),
      "utf8"
    );
    expect(sql).toContain(
      "ALTER TABLE public.tenant_whatsapp_configs ENABLE ROW LEVEL SECURITY;"
    );
    expect(sql).toContain("tenant_ids_for_roles(ARRAY['school_admin']");
  });
});
