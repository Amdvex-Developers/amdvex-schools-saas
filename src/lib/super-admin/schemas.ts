import * as z from "zod";
import { isValidCnic, normalizeCnic, normalizePkPhone } from "@/lib/pk-format";
import { isValidTenantSlug } from "@/lib/tenant/host";
import { evaluateSubscriptionStatus } from "@/lib/tenant/subscription";
import type {
  BillingCycle,
  ShiftType,
  SubscriptionPlan,
  Tenant,
  TenantStatus,
} from "@/types/database";

export function slugifySchoolName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

const slugField = z
  .string()
  .trim()
  .toLowerCase()
  .refine((val) => isValidTenantSlug(val), {
    error:
      "Use 3–50 lowercase letters, numbers, or hyphens (reserved names like www, api, admin are disallowed).",
  });

const pkPhoneField = z
  .string()
  .trim()
  .refine((val) => normalizePkPhone(val) !== null, {
    error: "Enter a valid Pakistani mobile number (e.g., 0300-1234567).",
  });

const optionalCnicField = z
  .string()
  .trim()
  .optional()
  .transform((val) => {
    if (!val) return undefined;
    return normalizeCnic(val);
  })
  .refine((val) => !val || isValidCnic(val), {
    error: "CNIC must match #####-#######-#.",
  });

const shiftsField = z
  .array(z.enum(["morning", "evening"]))
  .min(1, { error: "Select at least one shift (Morning or Evening)." });

export const PublicOnboardingSchema = z.object({
  planId: z.string().min(1, { error: "Select a monthly subscription plan." }),
  schoolName: z
    .string()
    .trim()
    .min(3, { error: "School name must be at least 3 characters." })
    .max(120),
  slug: slugField,
  city: z.string().trim().min(2, { error: "City is required." }).max(60),
  province: z.string().trim().min(2, { error: "Province is required." }).max(60),
  address: z.string().trim().max(250).optional(),
  schoolPhone: pkPhoneField,
  schoolEmail: z.email({ error: "Enter a valid school contact email." }).trim(),
  shiftsEnabled: shiftsField,
  primaryColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, { error: "Pick a valid hex color." })
    .default("#0f766e"),
  principalName: z
    .string()
    .trim()
    .min(3, { error: "Principal name must be at least 3 characters." })
    .max(100),
  principalEmail: z.email({ error: "Enter a valid Principal login email." }).trim(),
  principalPhone: pkPhoneField,
  principalCnic: optionalCnicField,
  principalPassword: z
    .string()
    .min(8, { error: "Password must be at least 8 characters." })
    .max(72),
  whatsappProviderMode: z
    .enum(["qr_gateway", "platform_managed", "meta_cloud_api", "custom_gateway"])
    .default("platform_managed"),
  whatsappPhoneNumber: z
    .string()
    .trim()
    .optional()
    .refine((val) => !val || normalizePkPhone(val) !== null, {
      error: "Enter a valid school WhatsApp number (e.g., 0300-1234567).",
    }),
  whatsappMetaPhoneNumberId: z.string().trim().max(80).optional(),
  whatsappMetaWabaId: z.string().trim().max(80).optional(),
  whatsappCustomGatewayUrl: z
    .string()
    .trim()
    .max(300)
    .optional()
    .refine((val) => !val || /^https?:\/\/[^\s]+$/i.test(val), {
      error: "Enter a valid http(s):// WhatsApp gateway URL.",
    }),
  whatsappAccessToken: z.string().trim().max(600).optional(),
  whatsappAutoSend: z.boolean().default(true),
});

export const OnboardingWithWhatsAppSchema = PublicOnboardingSchema.superRefine(
  (data, ctx) => {
    if (data.whatsappProviderMode === "meta_cloud_api") {
      if (!data.whatsappMetaPhoneNumberId) {
        ctx.addIssue({
          code: "custom",
          path: ["whatsappMetaPhoneNumberId"],
          message: "Meta Cloud API Phone Number ID is required.",
        });
      }
      if (!data.whatsappAccessToken) {
        ctx.addIssue({
          code: "custom",
          path: ["whatsappAccessToken"],
          message: "Meta Cloud API Permanent Access Token is required.",
        });
      }
    }
    if (
      data.whatsappProviderMode === "custom_gateway" &&
      !data.whatsappCustomGatewayUrl
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["whatsappCustomGatewayUrl"],
        message: "Enter your school's WhatsApp Gateway / Bridge HTTP URL.",
      });
    }
  }
);

export const SuperAdminCreateSchoolSchema = PublicOnboardingSchema.extend({
  initialStatus: z.enum(["trial", "active"]).default("active"),
  billingCycle: z.enum(["monthly", "quarterly", "annual"]).default("monthly"),
  registrationNo: z.string().trim().max(60).optional(),
  emisCode: z.string().trim().max(60).optional(),
  referredByBrokerId: z.uuid().optional(),
  referralCodeUsed: z.string().trim().toUpperCase().max(32).optional(),
  sourceLeadId: z.uuid().optional(),
});

export const UpdateSchoolSchema = z.object({
  tenantId: z.uuid(),
  name: z.string().trim().min(3).max(120),
  shortName: z.string().trim().max(30).optional(),
  city: z.string().trim().min(2).max(60),
  province: z.string().trim().min(2).max(60),
  address: z.string().trim().max(250).optional(),
  phone: z.string().trim().max(30).optional(),
  email: z.string().trim().max(120).optional(),
  registrationNo: z.string().trim().max(60).optional(),
  emisCode: z.string().trim().max(60).optional(),
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  shiftsEnabled: shiftsField,
  maxStudentsOverride: z
    .union([z.literal(""), z.coerce.number().int().positive().max(100000)])
    .optional(),
});

export const ManageSchoolSubscriptionSchema = z.object({
  tenantId: z.uuid(),
  planId: z.uuid(),
  status: z.enum(["trial", "active", "past_due", "suspended", "cancelled"]),
  billingCycle: z.enum(["monthly", "quarterly", "annual"]).default("monthly"),
  extendMonths: z.coerce.number().int().min(0).max(24).default(1),
  suspensionReason: z.string().trim().max(300).optional(),
  paymentReference: z.string().trim().max(120).optional(),
});

export const AllocateCreditsSchema = z.object({
  tenantId: z.uuid(),
  channel: z.enum(["sms", "whatsapp"]),
  creditsDelta: z.coerce
    .number()
    .int()
    .refine((n) => n !== 0, { error: "Credit adjustment cannot be 0." })
    .refine((n) => Math.abs(n) <= 500000, {
      error: "Adjustment cannot exceed 500,000 credits per operation.",
    }),
  reason: z.string().trim().min(3, { error: "Reason is required." }).max(200),
});

export const SubscriptionPlanSchema = z.object({
  planId: z.uuid().optional(),
  code: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9_-]{1,30}$/, {
      error: "Code must use lowercase letters, numbers, dashes, or underscores.",
    }),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).optional(),
  monthlyPricePkr: z.coerce.number().min(0).max(1000000),
  maxStudents: z.coerce.number().int().min(1).max(100000),
  maxStaff: z.coerce.number().int().min(1).max(10000),
  monthlySmsQuota: z.coerce.number().int().min(0).max(1000000),
  monthlyWhatsappQuota: z.coerce.number().int().min(0).max(1000000),
  sortOrder: z.coerce.number().int().min(0).max(999).default(10),
  isActive: z.boolean().default(true),
  jazzcashEasypaisa: z.boolean().default(true),
  eveningShift: z.boolean().default(true),
  qrCertificates: z.boolean().default(true),
});

export interface SchoolWithPlan extends Tenant {
  plan: SubscriptionPlan | null;
  active_students_count: number;
}

export interface PlatformMetrics {
  totalSchools: number;
  activeSchools: number;
  trialSchools: number;
  lockedSchools: number;
  totalActiveStudents: number;
  monthlyRecurringRevenuePkr: number;
  trialPipelineMrrPkr: number;
  totalSmsCredits: number;
  totalWhatsappCredits: number;
}

export function computePeriodEndDate(
  start: Date,
  status: TenantStatus,
  billingCycle: BillingCycle,
  extendMonths?: number
): Date {
  const end = new Date(start);
  if (status === "trial") {
    end.setUTCDate(end.getUTCDate() + 14);
    return end;
  }
  const months =
    extendMonths && extendMonths > 0
      ? extendMonths
      : billingCycle === "annual"
        ? 12
        : billingCycle === "quarterly"
          ? 3
          : 1;
  end.setUTCMonth(end.getUTCMonth() + months);
  return end;
}

export function computePlatformMetrics(
  schools: SchoolWithPlan[],
  now: Date = new Date()
): PlatformMetrics {
  let activeSchools = 0;
  let trialSchools = 0;
  let lockedSchools = 0;
  let totalActiveStudents = 0;
  let monthlyRecurringRevenuePkr = 0;
  let trialPipelineMrrPkr = 0;
  let totalSmsCredits = 0;
  let totalWhatsappCredits = 0;

  for (const school of schools) {
    totalActiveStudents += school.active_students_count;
    totalSmsCredits += school.sms_credits_balance;
    totalWhatsappCredits += school.whatsapp_credits_balance;

    const evalResult = evaluateSubscriptionStatus(school, now);
    const planPrice = Number(school.plan?.monthly_price_pkr ?? 0);

    if (evalResult.isLocked) {
      lockedSchools += 1;
    } else if (evalResult.reason === "trial") {
      trialSchools += 1;
      trialPipelineMrrPkr += planPrice;
    } else {
      activeSchools += 1;
      monthlyRecurringRevenuePkr += planPrice;
    }
  }

  return {
    totalSchools: schools.length,
    activeSchools,
    trialSchools,
    lockedSchools,
    totalActiveStudents,
    monthlyRecurringRevenuePkr,
    trialPipelineMrrPkr,
    totalSmsCredits,
    totalWhatsappCredits,
  };
}

export type { ShiftType };

