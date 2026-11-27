import * as z from "zod";
import {
  isValidCnic,
  normalizeCnic,
  normalizePkPhone,
} from "@/lib/pk-format";
import { buildRootUrl } from "@/lib/tenant/host";
import type {
  CertificateType,
  Family,
  InquiryStatus,
  LifecycleEventType,
  SchoolClass,
  StudentStatus,
} from "@/types/database";

const pkPhoneRequired = z
  .string()
  .trim()
  .refine((val) => normalizePkPhone(val) !== null, {
    error: "Enter a valid Pakistani mobile number (e.g., 0300-1234567).",
  });

const pkPhoneOptional = z
  .string()
  .trim()
  .optional()
  .refine((val) => !val || normalizePkPhone(val) !== null, {
    error: "Enter a valid Pakistani mobile number (e.g., 0300-1234567).",
  });

const requiredCnicField = z
  .string()
  .trim()
  .transform((val) => normalizeCnic(val))
  .refine((val) => isValidCnic(val), {
    error: "Father CNIC is required and must match #####-#######-#.",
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
    error: "CNIC / B-Form must match #####-#######-#.",
  });

const optionalDateField = z
  .string()
  .trim()
  .optional()
  .refine((val) => !val || /^\d{4}-\d{2}-\d{2}$/.test(val), {
    error: "Enter a valid date (YYYY-MM-DD).",
  });

const requiredDateField = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Select a valid date." });

export const CreateInquirySchema = z.object({
  studentName: z
    .string()
    .trim()
    .min(2, { error: "Student name must be at least 2 characters." })
    .max(120),
  fatherName: z
    .string()
    .trim()
    .min(2, { error: "Father name must be at least 2 characters." })
    .max(120),
  fatherCnic: optionalCnicField,
  fatherPhone: pkPhoneRequired,
  dateOfBirth: optionalDateField,
  gender: z.enum(["male", "female", "other"]).optional(),
  desiredClassId: z
    .string()
    .trim()
    .optional()
    .refine((v) => !v || z.uuid().safeParse(v).success, {
      error: "Select a valid desired class.",
    }),
  preferredShift: z.enum(["morning", "evening"]).default("morning"),
  previousSchool: z.string().trim().max(120).optional(),
  entryTestDate: z.string().trim().optional(),
  entryTestRemarks: z.string().trim().max(300).optional(),
});

export const RecordEntryTestSchema = z
  .object({
    inquiryId: z.uuid({ error: "Invalid inquiry ID." }),
    status: z.enum([
      "new",
      "entry_test_scheduled",
      "entry_test_passed",
      "entry_test_failed",
      "rejected",
    ]),
    entryTestDate: z.string().trim().optional(),
    totalMarks: z
      .union([z.literal(""), z.coerce.number().positive().max(1000)])
      .optional(),
    obtainedMarks: z
      .union([z.literal(""), z.coerce.number().min(0).max(1000)])
      .optional(),
    remarks: z.string().trim().max(300).optional(),
  })
  .refine(
    (data) => {
      if (
        typeof data.obtainedMarks === "number" &&
        typeof data.totalMarks === "number"
      ) {
        return data.obtainedMarks <= data.totalMarks;
      }
      return true;
    },
    {
      path: ["obtainedMarks"],
      error: "Obtained marks cannot exceed total entry test marks.",
    }
  );

const StudentAdmissionCoreSchema = z
  .object({
    studentName: z
      .string()
      .trim()
      .min(2, { error: "Student full name is required." })
      .max(120),
    dateOfBirth: requiredDateField,
    gender: z.enum(["male", "female", "other"], {
      error: "Select gender.",
    }),
    bFormNo: optionalCnicField,
    classId: z.uuid({ error: "Select admission class." }),
    sectionId: z
      .string()
      .trim()
      .optional()
      .refine((v) => !v || z.uuid().safeParse(v).success, {
        error: "Invalid section selection.",
      }),
    academicYearId: z
      .string()
      .trim()
      .optional()
      .refine((v) => !v || z.uuid().safeParse(v).success, {
        error: "Invalid academic year.",
      }),
    shift: z.enum(["morning", "evening"]).default("morning"),
    admissionDate: optionalDateField,
    rollNo: z.string().trim().max(30).optional(),
    bloodGroup: z.string().trim().max(10).optional(),
    medicalNotes: z.string().trim().max(300).optional(),
    address: z.string().trim().max(250).optional(),
    fatherName: z
      .string()
      .trim()
      .min(2, { error: "Father name is required." })
      .max(120),
    fatherCnic: requiredCnicField,
    fatherPhone: pkPhoneRequired,
    motherName: z.string().trim().max(120).optional(),
    motherPhone: pkPhoneOptional,
    city: z.string().trim().max(60).optional(),
    siblingDiscountPercent: z.coerce
      .number()
      .min(0, { error: "Discount cannot be negative." })
      .max(100, { error: "Discount cannot exceed 100%." })
      .default(0),
    createParentLogin: z.boolean().default(false),
    parentEmail: z
      .string()
      .trim()
      .optional()
      .refine((v) => !v || z.email().safeParse(v).success, {
        error: "Enter a valid Parent Portal email address.",
      }),
    parentPassword: z
      .string()
      .optional()
      .transform((v) => (v && v.length > 0 ? v : undefined))
      .refine((v) => !v || (v.length >= 8 && v.length <= 72), {
        error: "Parent password must be 8–72 characters.",
      }),
  })
  .refine(
    (data) => {
      if (!data.createParentLogin) return true;
      return Boolean(data.parentEmail);
    },
    {
      path: ["parentEmail"],
      error: "Parent email is required when creating a Parent Portal login.",
    }
  );

export const ConvertInquiryToStudentSchema = StudentAdmissionCoreSchema.safeExtend({
  inquiryId: z.uuid({ error: "Invalid inquiry identifier." }),
});

export const DirectAdmitStudentSchema = StudentAdmissionCoreSchema;

export const UpdateStudentSchema = z.object({
  studentId: z.uuid({ error: "Invalid student identifier." }),
  fullName: z.string().trim().min(2).max(120),
  dateOfBirth: requiredDateField,
  gender: z.enum(["male", "female", "other"]),
  bFormNo: optionalCnicField,
  classId: z.uuid(),
  sectionId: z
    .string()
    .trim()
    .optional()
    .refine((v) => !v || z.uuid().safeParse(v).success, {
      error: "Invalid section selection.",
    }),
  academicYearId: z
    .string()
    .trim()
    .optional()
    .refine((v) => !v || z.uuid().safeParse(v).success, {
      error: "Invalid academic year.",
    }),
  shift: z.enum(["morning", "evening"]),
  rollNo: z.string().trim().max(30).optional(),
  status: z.enum(["active", "promoted", "graduated", "left", "expelled"]),
  bloodGroup: z.string().trim().max(10).optional(),
  medicalNotes: z.string().trim().max(300).optional(),
  address: z.string().trim().max(250).optional(),
});

export const UpdateFamilyKinshipSchema = z
  .object({
    familyId: z.uuid({ error: "Invalid family identifier." }),
    fatherName: z.string().trim().min(2).max(120),
    fatherPhone: pkPhoneRequired,
    motherName: z.string().trim().max(120).optional(),
    motherPhone: pkPhoneOptional,
    guardianName: z.string().trim().max(120).optional(),
    guardianPhone: pkPhoneOptional,
    email: z
      .string()
      .trim()
      .optional()
      .refine((v) => !v || z.email().safeParse(v).success, {
        error: "Enter a valid family email.",
      }),
    address: z.string().trim().max(250).optional(),
    city: z.string().trim().max(60).optional(),
    siblingDiscountPercent: z.coerce.number().min(0).max(100).default(0),
    createParentLogin: z.boolean().default(false),
    parentEmail: z
      .string()
      .trim()
      .optional()
      .refine((v) => !v || z.email().safeParse(v).success, {
        error: "Enter a valid parent login email.",
      }),
    parentPassword: z
      .string()
      .optional()
      .transform((v) => (v && v.length > 0 ? v : undefined))
      .refine((v) => !v || (v.length >= 8 && v.length <= 72), {
        error: "Parent password must be 8–72 characters.",
      }),
  })
  .refine(
    (d) => !d.createParentLogin || Boolean(d.parentEmail),
    {
      path: ["parentEmail"],
      error: "Parent email is required to provision a Parent Portal login.",
    }
  );

export const LinkStudentToFamilyByCnicSchema = z.object({
  studentId: z.uuid({ error: "Invalid student ID." }),
  fatherCnic: requiredCnicField,
});

export const BulkPromoteStudentsSchema = z
  .object({
    fromClassId: z.uuid({ error: "Select the source class." }),
    fromSectionId: z
      .string()
      .trim()
      .optional()
      .refine((v) => !v || z.uuid().safeParse(v).success, {
        error: "Invalid source section.",
      }),
    targetMode: z.enum(["promote", "graduate"]).default("promote"),
    toClassId: z
      .string()
      .trim()
      .optional()
      .refine((v) => !v || z.uuid().safeParse(v).success, {
        error: "Select the destination class.",
      }),
    toSectionId: z
      .string()
      .trim()
      .optional()
      .refine((v) => !v || z.uuid().safeParse(v).success, {
        error: "Invalid destination section.",
      }),
    toAcademicYearId: z
      .string()
      .trim()
      .optional()
      .refine((v) => !v || z.uuid().safeParse(v).success, {
        error: "Invalid academic year.",
      }),
    toShift: z.enum(["morning", "evening"]).default("morning"),
    remarks: z.string().trim().max(250).optional(),
    studentIds: z
      .array(z.uuid())
      .min(1, { error: "Select at least one student to promote." }),
  })
  .refine(
    (d) => {
      if (d.targetMode === "graduate") return true;
      return Boolean(d.toClassId);
    },
    {
      path: ["toClassId"],
      error: "Select a destination class for promotion.",
    }
  );

export const AddLifecycleEventSchema = z.object({
  studentId: z.uuid({ error: "Invalid student ID." }),
  eventType: z.enum(["warning", "transferred", "left", "promoted", "admitted"]),
  description: z
    .string()
    .trim()
    .min(3, { error: "Provide an event note or description." })
    .max(400),
  markStudentLeft: z.boolean().default(false),
});

export const IssueCertificateSchema = z.object({
  studentId: z.uuid({ error: "Select a student." }),
  certificateType: z.enum(["slc", "character", "bonafide"]),
  issueDate: optionalDateField,
  lastClassName: z.string().trim().max(80).optional(),
  conductRating: z.string().trim().max(40).default("Good"),
  remarks: z.string().trim().max(400).optional(),
  markStudentLeft: z.boolean().default(false),
});

export const INQUIRY_STATUS_LABELS: Record<InquiryStatus, string> = {
  new: "Walk-In / New",
  entry_test_scheduled: "Entry Test Scheduled",
  entry_test_passed: "Test Passed",
  entry_test_failed: "Test Failed",
  converted: "Admitted",
  rejected: "Closed / Rejected",
};

export const STUDENT_STATUS_LABELS: Record<StudentStatus, string> = {
  active: "Active",
  promoted: "Promoted",
  graduated: "Graduated",
  left: "Left (SLC)",
  expelled: "Expelled",
};

export const LIFECYCLE_EVENT_LABELS: Record<LifecycleEventType, string> = {
  admitted: "Admitted to Campus",
  promoted: "Promoted / Graduated",
  transferred: "Section / Class Transfer",
  warning: "Conduct / Attendance Warning",
  slc_issued: "SLC Issued",
  character_cert_issued: "Character Certificate Issued",
  bonafide_issued: "Bonafide Letter Issued",
  left: "Left School",
};

export const CERTIFICATE_TYPE_LABELS: Record<CertificateType, string> = {
  slc: "School Leaving Certificate (SLC)",
  character: "Character Certificate",
  bonafide: "Bonafide Student Letter",
};

export function canAdmitStudentsWithinPlan(
  currentActiveStudentsCount: number,
  studentsToAdd: number,
  maxStudentsLimit: number | null | undefined
): { allowed: boolean; limit: number | null; remaining: number | null } {
  if (!maxStudentsLimit || maxStudentsLimit <= 0) {
    return { allowed: true, limit: null, remaining: null };
  }
  const remaining = Math.max(0, maxStudentsLimit - currentActiveStudentsCount);
  return {
    allowed: currentActiveStudentsCount + studentsToAdd <= maxStudentsLimit,
    limit: maxStudentsLimit,
    remaining,
  };
}

export function findMatchingFamily(
  families: Pick<Family, "id" | "father_cnic" | "father_phone">[],
  fatherCnic?: string | null,
  fatherPhone?: string | null
): Pick<Family, "id" | "father_cnic" | "father_phone"> | null {
  const normalizedCnic = fatherCnic ? normalizeCnic(fatherCnic) : "";
  if (isValidCnic(normalizedCnic)) {
    const byCnic = families.find((f) => f.father_cnic === normalizedCnic);
    if (byCnic) return byCnic;
  }

  const normalizedPhone = fatherPhone ? normalizePkPhone(fatherPhone) : null;
  if (normalizedPhone) {
    const byPhone = families.find(
      (f) =>
        f.father_phone === normalizedPhone ||
        normalizePkPhone(f.father_phone) === normalizedPhone
    );
    if (byPhone) return byPhone;
  }

  return null;
}

export function computeSuggestedSiblingDiscount(siblingOrder: number): number {
  if (siblingOrder >= 3) return 25;
  if (siblingOrder === 2) return 10;
  return 0;
}

export function resolveNextPromotionClass(
  classes: Pick<SchoolClass, "id" | "name" | "level_order">[],
  currentClassId: string
): Pick<SchoolClass, "id" | "name" | "level_order"> | null {
  const sorted = [...classes].sort((a, b) => a.level_order - b.level_order);
  const idx = sorted.findIndex((c) => c.id === currentClassId);
  if (idx === -1 || idx + 1 >= sorted.length) return null;
  return sorted[idx + 1] ?? null;
}

export function extractHighestSequenceNumber(
  codes: string[],
  prefixWithYear: string
): number {
  let maxSeq = 0;
  const escaped = prefixWithYear.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`^${escaped}(\\d+)$`);
  for (const code of codes) {
    const match = re.exec(code.trim());
    if (match?.[1]) {
      const n = Number.parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxSeq) {
        maxSeq = n;
      }
    }
  }
  return maxSeq;
}

export function formatSequentialCode(
  prefix: string,
  year: number,
  sequence: number
): string {
  return `${prefix}-${year}-${String(sequence).padStart(4, "0")}`;
}

export function buildCertificateVerificationUrl(
  token: string,
  rootDomain: string,
  protocol: "http" | "https"
): string {
  return buildRootUrl(`/verify/${token}`, rootDomain, protocol);
}

