import { describe, expect, it } from "vitest";
import {
  AllocateCreditsSchema,
  computePeriodEndDate,
  computePlatformMetrics,
  PublicOnboardingSchema,
  slugifySchoolName,
  SubscriptionPlanSchema,
  type SchoolWithPlan,
} from "@/lib/super-admin/schemas";
import type { SubscriptionPlan } from "@/types/database";

describe("Super Admin & School Onboarding Validation", () => {
  it("slugifies school names cleanly into subdomain slugs", () => {
    expect(slugifySchoolName("Quaid-e-Azam Model High School")).toBe(
      "quaid-e-azam-model-high-school"
    );
    expect(slugifySchoolName("  St. Mary's Academy (Lahore)! ")).toBe(
      "st-marys-academy-lahore"
    );
  });

  it("validates Pakistani onboarding payloads and rejects reserved slugs", () => {
    const valid = PublicOnboardingSchema.safeParse({
      planId: "growth",
      schoolName: "Al-Noor Public School",
      slug: "al-noor-lahore",
      city: "Lahore",
      province: "Punjab",
      schoolPhone: "0300-1234567",
      schoolEmail: "info@alnoor.edu.pk",
      shiftsEnabled: ["morning", "evening"],
      primaryColor: "#0f766e",
      principalName: "Tariq Mahmood",
      principalEmail: "principal@alnoor.edu.pk",
      principalPhone: "03217654321",
      principalCnic: "3520212345671",
      principalPassword: "StrongPassword123",
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.principalCnic).toBe("35202-1234567-1");
    }

    const reserved = PublicOnboardingSchema.safeParse({
      planId: "growth",
      schoolName: "Admin School",
      slug: "super-admin",
      city: "Karachi",
      province: "Sindh",
      schoolPhone: "0300-1234567",
      schoolEmail: "info@school.pk",
      shiftsEnabled: ["morning"],
      principalName: "Principal Name",
      principalEmail: "p@school.pk",
      principalPhone: "0300-1234567",
      principalPassword: "StrongPassword123",
    });
    expect(reserved.success).toBe(false);
  });

  it("validates credit allocations and subscription plans", () => {
    expect(
      AllocateCreditsSchema.safeParse({
        tenantId: "11111111-1111-4111-8111-111111111111",
        channel: "sms",
        creditsDelta: 0,
        reason: "Zero invalid",
      }).success
    ).toBe(false);

    expect(
      AllocateCreditsSchema.safeParse({
        tenantId: "11111111-1111-4111-8111-111111111111",
        channel: "whatsapp",
        creditsDelta: 2500,
        reason: "Monthly bundle",
      }).success
    ).toBe(true);

    expect(
      SubscriptionPlanSchema.safeParse({
        code: "campus-pro",
        name: "Campus Pro",
        monthlyPricePkr: 12000,
        maxStudents: 1200,
        maxStaff: 100,
        monthlySmsQuota: 5000,
        monthlyWhatsappQuota: 3000,
      }).success
    ).toBe(true);
  });

  it("computes subscription period end dates for trial, monthly, quarterly, annual", () => {
    const start = new Date("2026-11-01T00:00:00Z");
    expect(computePeriodEndDate(start, "trial", "monthly").toISOString()).toBe(
      "2026-11-15T00:00:00.000Z"
    );
    expect(computePeriodEndDate(start, "active", "monthly").toISOString()).toBe(
      "2026-12-01T00:00:00.000Z"
    );
    expect(
      computePeriodEndDate(start, "active", "quarterly").toISOString()
    ).toBe("2027-02-01T00:00:00.000Z");
    expect(computePeriodEndDate(start, "active", "annual").toISOString()).toBe(
      "2027-11-01T00:00:00.000Z"
    );
  });

  it("computes platform MRR, active students, and trial pipeline accurately", () => {
    const growthPlan: SubscriptionPlan = {
      id: "p1",
      code: "growth",
      name: "Growth",
      description: null,
      monthly_price_pkr: 9500,
      max_students: 800,
      max_staff: 75,
      monthly_sms_quota: 4000,
      monthly_whatsapp_quota: 2500,
      features: {},
      is_active: true,
      sort_order: 2,
    };

    const now = new Date("2026-11-25T00:00:00Z");
    const makeSchool = (
      overrides: Partial<SchoolWithPlan>
    ): SchoolWithPlan => ({
      id: "t1",
      slug: "school-1",
      name: "School 1",
      short_name: null,
      registration_no: null,
      emis_code: null,
      city: "Lahore",
      province: "Punjab",
      address: null,
      phone: null,
      email: null,
      logo_url: null,
      primary_color: "#0f766e",
      shifts_enabled: ["morning"],
      status: "active",
      subscription_plan_id: "p1",
      subscription_starts_at: "2026-11-01T00:00:00Z",
      subscription_ends_at: "2026-12-01T00:00:00Z",
      trial_ends_at: null,
      max_students_override: null,
      sms_credits_balance: 1000,
      whatsapp_credits_balance: 500,
      suspension_reason: null,
      created_at: "2026-11-01T00:00:00Z",
      updated_at: "2026-11-01T00:00:00Z",
      plan: growthPlan,
      active_students_count: 150,
      ...overrides,
    });

    const metrics = computePlatformMetrics(
      [
        makeSchool({ id: "t1", slug: "s1", active_students_count: 200 }),
        makeSchool({
          id: "t2",
          slug: "s2",
          status: "trial",
          trial_ends_at: "2026-12-05T00:00:00Z",
          active_students_count: 45,
          sms_credits_balance: 250,
          whatsapp_credits_balance: 100,
        }),
        makeSchool({
          id: "t3",
          slug: "s3",
          status: "suspended",
          active_students_count: 80,
          sms_credits_balance: 0,
          whatsapp_credits_balance: 0,
        }),
      ],
      now
    );

    expect(metrics.totalSchools).toBe(3);
    expect(metrics.activeSchools).toBe(1);
    expect(metrics.trialSchools).toBe(1);
    expect(metrics.lockedSchools).toBe(1);
    expect(metrics.totalActiveStudents).toBe(325);
    expect(metrics.monthlyRecurringRevenuePkr).toBe(9500);
    expect(metrics.trialPipelineMrrPkr).toBe(9500);
    expect(metrics.totalSmsCredits).toBe(1250);
    expect(metrics.totalWhatsappCredits).toBe(600);
  });
});

