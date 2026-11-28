import * as z from "zod";
import { isValidCnic, normalizeCnic, normalizePkPhone } from "@/lib/pk-format";

const pkPhoneRequired = z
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

export const referralCodeField = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9-]{3,32}$/, {
    error:
      "Referral code must be 3–32 uppercase letters, numbers, or hyphens (e.g. LAHORE-01).",
  });

export const CreateBrokerSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(3, { error: "Broker full name must be at least 3 characters." })
    .max(100),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email({ error: "Enter a valid broker login email." })),
  password: z
    .string()
    .min(8, { error: "Password must be at least 8 characters." })
    .max(72),
  phone: pkPhoneRequired,
  cnic: optionalCnicField,
  city: z.string().trim().min(2, { error: "City is required." }).max(60),
  referralCode: referralCodeField,
  commissionPercent: z.coerce
    .number()
    .min(0, { error: "Commission cannot be negative." })
    .max(100, { error: "Commission cannot exceed 100%." }),
});

export const UpdateBrokerSchema = z.object({
  brokerId: z.uuid({ error: "Invalid broker identifier." }),
  fullName: z
    .string()
    .trim()
    .min(3, { error: "Broker full name must be at least 3 characters." })
    .max(100),
  phone: pkPhoneRequired,
  cnic: optionalCnicField,
  city: z.string().trim().min(2, { error: "City is required." }).max(60),
  referralCode: referralCodeField,
  commissionPercent: z.coerce.number().min(0).max(100),
  status: z.enum(["active", "suspended"]),
});

export const SubmitBrokerLeadSchema = z.object({
  schoolName: z
    .string()
    .trim()
    .min(3, { error: "School name must be at least 3 characters." })
    .max(120),
  city: z.string().trim().min(2, { error: "City is required." }).max(60),
  principalName: z
    .string()
    .trim()
    .min(3, { error: "Principal name must be at least 3 characters." })
    .max(100),
  principalPhone: pkPhoneRequired,
  approxStudents: z
    .union([
      z.literal(""),
      z.coerce
        .number()
        .int()
        .min(1, { error: "Approximate student count must be at least 1." })
        .max(50000),
    ])
    .optional(),
  notes: z.string().trim().max(600).optional(),
});

export const RejectBrokerLeadSchema = z.object({
  leadId: z.uuid({ error: "Invalid onboarding request identifier." }),
  rejectionReason: z.string().trim().max(300).optional(),
});

export function suggestReferralCode(fullName: string, city = "PK"): string {
  const nameToken = fullName
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "")
    .slice(0, 6);
  const cityToken = city
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "")
    .slice(0, 3);
  const prefix = nameToken.length >= 2 ? nameToken : "PARTNER";
  const suffix = cityToken.length >= 2 ? cityToken : "PK";
  return `${prefix}-${suffix}`.slice(0, 32);
}

