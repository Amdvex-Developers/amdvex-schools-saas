import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  buildAbsentAlertLogInserts,
  filterDeduplicatedAbsentCandidates,
} from "../src/lib/academics-ops/absent-alerts";
import {
  decryptSecret,
  encryptSecret,
  maskSecretTail,
} from "../src/lib/comms/crypto";
import { dispatchViaCommsProvider } from "../src/lib/comms/provider";
import {
  DEFAULT_QR_ABSENT_TEMPLATE,
  SaveWhatsAppIntegrationSchema,
} from "../src/lib/comms/schemas";
import { OnboardingWithWhatsAppSchema } from "../src/lib/super-admin/schemas";
import {
  extractPhoneFromBaileysUser,
  formatPakistanJid,
  normalizePakistanDigits,
} from "../whatsapp-gateway/phone.js";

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

  it("normalizes Pakistani numbers to Baileys JID format", () => {
    expect(normalizePakistanDigits("0300-1234567")).toBe("923001234567");
    expect(normalizePakistanDigits("+92 321 7654321")).toBe("923217654321");
    expect(normalizePakistanDigits("3001112233")).toBe("923001112233");
    expect(formatPakistanJid("03001234567")).toBe("923001234567@s.whatsapp.net");
    expect(formatPakistanJid("123")).toBeNull();
    expect(extractPhoneFromBaileysUser("923001234567:12@s.whatsapp.net")).toBe(
      "+923001234567"
    );
  });

  it("routes QR Gateway messages with x-api-key and enforces absent-alert idempotency", async () => {
    process.env.WHATSAPP_GATEWAY_URL = "http://localhost:4000";
    process.env.WHATSAPP_GATEWAY_SECRET = "test-gw-secret";

    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({ success: true, messageId: "BAE5F1234567890" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const qrRes = await dispatchViaCommsProvider({
      logId: "44444444-4444-4444-8444-444444444444",
      channel: "whatsapp",
      recipientPhone: "0300-1234567",
      renderedBody: "Absent notice",
      tenantWhatsApp: {
        tenantId: "22222222-2222-4222-8222-222222222222",
        providerMode: "qr_gateway",
        providerType: "qr_gateway",
        connectionStatus: "connected",
        whatsappPhoneNumber: "+923001112233",
        metaPhoneNumberId: null,
        metaWabaId: null,
        customGatewayUrl: null,
        accessToken: null,
        autoSendEnabled: true,
        autoAbsentEnabled: true,
        autoOnAbsent: true,
        autoOnChallan: true,
        autoOnReceipt: true,
        autoOnExamPublish: true,
        autoOnBirthday: true,
      },
    });

    expect(qrRes.status).toBe("sent");
    expect(qrRes.providerMessageId).toBe("BAE5F1234567890");
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:4000/api/sessions/22222222-2222-4222-8222-222222222222/send",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          "x-api-key": "test-gw-secret",
        }),
      })
    );

    const alreadySent = new Set(["stu-1"]);
    const candidates = [
      {
        studentId: "stu-1",
        studentName: "Ali Raza",
        fatherName: "Raza Khan",
        recipientPhone: "03001112233",
      },
      {
        studentId: "stu-2",
        studentName: "Bilal Ahmed",
        fatherName: "Muhammad Tariq",
        recipientPhone: "03217654321",
      },
      {
        studentId: "stu-2",
        studentName: "Bilal Ahmed",
        fatherName: "Muhammad Tariq",
        recipientPhone: "03217654321",
      },
      {
        studentId: "stu-3",
        studentName: "No Phone",
        fatherName: "Guardian",
        recipientPhone: null,
      },
    ];

    expect(filterDeduplicatedAbsentCandidates(candidates, alreadySent)).toHaveLength(1);

    const inserts = buildAbsentAlertLogInserts({
      tenantId: "22222222-2222-4222-8222-222222222222",
      actorUserId: "99999999-9999-4999-8999-999999999999",
      schoolName: "Al-Noor Grammar School",
      className: "Class 5",
      sectionName: "A",
      attendanceDate: "2026-12-15",
      shift: "morning",
      channel: "whatsapp",
      eventType: "absent_alert",
      templateBody: DEFAULT_QR_ABSENT_TEMPLATE,
      creditsPerMessage: 0,
      candidates,
      alreadySentStudentIds: alreadySent,
    });

    expect(inserts).toHaveLength(1);
    expect(inserts[0]).toMatchObject({
      student_id: "stu-2",
      event_type: "absent_alert",
      channel: "whatsapp",
      attendance_date: "2026-12-15",
      credits_used: 0,
      status: "queued",
    });
    expect(inserts[0].rendered_body).toContain("Bilal Ahmed");
    expect(inserts[0].rendered_body).toContain("Class 5");
    expect(inserts[0].rendered_body).toContain("Al-Noor Grammar School");
  });

  it("includes QR gateway schema & absent_alert dedupe index in migration 0009", () => {
    const sql = fs.readFileSync(
      path.resolve(
        process.cwd(),
        "supabase/migrations/0009_whatsapp_qr_gateway.sql"
      ),
      "utf8"
    );
    expect(sql).toContain("ADD VALUE IF NOT EXISTS 'qr_gateway'");
    expect(sql).toContain("ADD VALUE IF NOT EXISTS 'absent_alert'");
    expect(sql).toContain("auto_absent_enabled");
    expect(sql).toContain("absent_template");
    expect(sql).toContain("notification_logs_absent_dedupe_idx");
  });
});
