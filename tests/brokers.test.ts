import { describe, expect, it } from "vitest";
import {
  CreateBrokerSchema,
  RejectBrokerLeadSchema,
  SubmitBrokerLeadSchema,
  UpdateBrokerSchema,
  suggestReferralCode,
} from "@/lib/brokers/schemas";
import { RESERVED_SUBDOMAINS, isValidTenantSlug } from "@/lib/tenant/host";
import { ROLE_DISPLAY_NAMES, getRoleHomePath } from "@/lib/tenant/subscription";

describe("Broker portal schemas and routing", () => {
  it("maps broker role home path to /broker and defines Partner Broker label", () => {
    expect(getRoleHomePath("broker")).toBe("/broker");
    expect(ROLE_DISPLAY_NAMES.broker).toBe("Partner Broker");
  });

  it("reserves portal and auth paths from tenant slug allocation", () => {
    expect(RESERVED_SUBDOMAINS.has("broker")).toBe(true);
    expect(RESERVED_SUBDOMAINS.has("onboarding")).toBe(true);
    expect(RESERVED_SUBDOMAINS.has("login")).toBe(true);
    expect(RESERVED_SUBDOMAINS.has("unauthorized")).toBe(true);
    expect(isValidTenantSlug("broker")).toBe(false);
    expect(isValidTenantSlug("al-noor-academy")).toBe(true);
  });

  it("generates uppercase alphanumeric referral codes cleanly", () => {
    expect(suggestReferralCode("Bilal Ahmad", "Lahore")).toBe("BILALA-LAH");
    expect(suggestReferralCode("Tariq Mahmood", "Karachi")).toBe("TARIQM-KAR");
    expect(suggestReferralCode("A.", "")).toBe("PARTNER-PK");
  });

  it("validates Super Admin broker creation and updates", () => {
    const validCreate = CreateBrokerSchema.safeParse({
      fullName: "Usman Tariq",
      email: "Usman.Broker@Example.com ",
      password: "StrongPassword123",
      phone: "0300-1234567",
      cnic: "35202-1234567-1",
      city: "Lahore",
      referralCode: "usman-lhr",
      commissionPercent: "12.5",
    });
    expect(validCreate.success).toBe(true);
    if (validCreate.success) {
      expect(validCreate.data.email).toBe("usman.broker@example.com");
      expect(validCreate.data.referralCode).toBe("USMAN-LHR");
      expect(validCreate.data.commissionPercent).toBe(12.5);
    }

    const invalidCommission = CreateBrokerSchema.safeParse({
      fullName: "Usman Tariq",
      email: "usman@example.com",
      password: "StrongPassword123",
      phone: "0300-1234567",
      city: "Lahore",
      referralCode: "USMAN-LHR",
      commissionPercent: 150,
    });
    expect(invalidCommission.success).toBe(false);

    const validUpdate = UpdateBrokerSchema.safeParse({
      brokerId: "550e8400-e29b-41d4-a716-446655440000",
      fullName: "Usman Tariq",
      phone: "0300-1234567",
      city: "Multan",
      referralCode: "USMAN-MLT",
      commissionPercent: 10,
      status: "suspended",
    });
    expect(validUpdate.success).toBe(true);
  });

  it("validates locked-down broker lead submissions and rejections", () => {
    const validLead = SubmitBrokerLeadSchema.safeParse({
      schoolName: "Crescent Model High School",
      city: "Faisalabad",
      principalName: "Dr. Farooq Anwar",
      principalPhone: "0321-7654321",
      approxStudents: "420",
      notes: "Interested in Growth Campus plan with biometric SMS.",
    });
    expect(validLead.success).toBe(true);

    const badPhoneLead = SubmitBrokerLeadSchema.safeParse({
      schoolName: "Crescent Model High School",
      city: "Faisalabad",
      principalName: "Dr. Farooq Anwar",
      principalPhone: "12345",
    });
    expect(badPhoneLead.success).toBe(false);

    const rejectCheck = RejectBrokerLeadSchema.safeParse({
      leadId: "550e8400-e29b-41d4-a716-446655440000",
      rejectionReason: "Duplicate school submission",
    });
    expect(rejectCheck.success).toBe(true);
  });
});

