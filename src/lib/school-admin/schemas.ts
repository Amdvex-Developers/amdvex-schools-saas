import * as z from "zod";
import {
  isValidCnic,
  normalizeCnic,
  normalizePkPhone,
} from "@/lib/pk-format";
import type { SchoolRole } from "@/types/database";

export const STAFF_ASSIGNABLE_ROLES = [
  "school_admin",
  "accountant",
  "teacher",
] as const satisfies readonly SchoolRole[];

export const DEFAULT_PAKISTANI_SUBJECTS = [
  { name: "English", code: "ENG" },
  { name: "Urdu", code: "URD" },
  { name: "Mathematics", code: "MATH" },
  { name: "Islamiat", code: "ISL" },
  { name: "Pakistan Studies", code: "PST" },
  { name: "General Science", code: "SCI" },
  { name: "Computer Science", code: "CS" },
  { name: "Nazra Quran", code: "NAZ" },
] as const;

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
  .min(1, { error: "Select at least one active shift (Morning or Evening)." });

export const UpdateCampusProfileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(3, { error: "School name must be at least 3 characters." })
    .max(120),
  shortName: z.string().trim().max(30).optional(),
  registrationNo: z.string().trim().max(60).optional(),
  emisCode: z.string().trim().max(60).optional(),
  city: z.string().trim().min(2, { error: "City is required." }).max(60),
  province: z.string().trim().min(2, { error: "Province is required." }).max(60),
  address: z.string().trim().max(250).optional(),
  phone: pkPhoneOptional,
  email: z
    .string()
    .trim()
    .optional()
    .refine((val) => !val || z.email().safeParse(val).success, {
      error: "Enter a valid school contact email.",
    }),
  primaryColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, { error: "Pick a valid hex color." }),
  shiftsEnabled: shiftsField,
  logoUrl: z
    .string()
    .trim()
    .max(300)
    .optional()
    .refine(
      (val) => {
        if (!val) return true;
        if (/^https?:\/\/[^\s]+$/i.test(val)) return true;
        // Allow stored Cloudflare R2 object keys (e.g. tenants/<id>/school-logos/logo.png)
        return /^tenants\/[a-zA-Z0-9/_.-]+$/.test(val);
      },
      {
        error:
          "Enter a valid http(s):// image URL or Cloudflare R2 asset key.",
      }
    ),
});

export const CreateStaffMemberSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(3, { error: "Full name must be at least 3 characters." })
    .max(100),
  email: z.email({ error: "Enter a valid staff email address." }).trim().toLowerCase(),
  phone: pkPhoneRequired,
  cnic: optionalCnicField,
  role: z.enum(STAFF_ASSIGNABLE_ROLES, {
    error: "Select Principal/Admin, Accountant, or Teacher.",
  }),
  designation: z.string().trim().max(80).optional(),
  employeeCode: z.string().trim().max(30).optional(),
  password: z
    .string()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined))
    .refine((v) => !v || (v.length >= 8 && v.length <= 72), {
      error: "Initial password must be 8–72 characters.",
    }),
});

export const UpdateStaffMembershipSchema = z.object({
  membershipId: z.uuid({ error: "Invalid staff membership identifier." }),
  role: z.enum(STAFF_ASSIGNABLE_ROLES),
  designation: z.string().trim().max(80).optional(),
  employeeCode: z.string().trim().max(30).optional(),
  isActive: z.boolean(),
});

export const AcademicYearSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(4, { error: "Academic year label is required (e.g. 2026-2027)." })
      .max(40),
    startDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Select a valid start date." }),
    endDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Select a valid end date." }),
    isCurrent: z.boolean().default(false),
  })
  .refine((data) => data.endDate > data.startDate, {
    path: ["endDate"],
    error: "End date must be after start date.",
  });

export const SchoolClassSchema = z.object({
  classId: z.uuid().optional(),
  name: z
    .string()
    .trim()
    .min(1, { error: "Class name is required (e.g. Class 5 or Playgroup)." })
    .max(50),
  levelOrder: z.coerce
    .number()
    .int()
    .min(1, { error: "Level order must be at least 1." })
    .max(100),
  defaultMonthlyFeePkr: z.coerce
    .number()
    .min(0, { error: "Monthly fee cannot be negative." })
    .max(500000),
});

export const SchoolSectionSchema = z.object({
  sectionId: z.uuid().optional(),
  classId: z.uuid({ error: "Select a class." }),
  name: z
    .string()
    .trim()
    .min(1, { error: "Section name is required (e.g. A, B, Iqbal)." })
    .max(30),
  shift: z.enum(["morning", "evening"]),
  capacity: z.coerce
    .number()
    .int()
    .min(1, { error: "Capacity must be at least 1." })
    .max(500),
  classTeacherUserId: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : undefined))
    .refine((v) => !v || z.uuid().safeParse(v).success, {
      error: "Invalid class teacher selection.",
    }),
});

export const SubjectSchema = z.object({
  subjectId: z.uuid().optional(),
  name: z
    .string()
    .trim()
    .min(2, { error: "Subject name must be at least 2 characters." })
    .max(80),
  code: z
    .string()
    .trim()
    .max(16)
    .optional()
    .transform((v) => (v ? v.toUpperCase() : undefined)),
});

export const AssignClassSubjectSchema = z
  .object({
    classId: z.uuid({ error: "Select a class." }),
    subjectId: z.uuid({ error: "Select a subject." }),
    totalMarks: z.coerce.number().positive({ error: "Total marks must be > 0." }).max(1000),
    passingMarks: z.coerce.number().min(0, { error: "Passing marks must be >= 0." }).max(1000),
    teacherUserId: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v ? v : undefined))
      .refine((v) => !v || z.uuid().safeParse(v).success, {
        error: "Invalid subject teacher selection.",
      }),
  })
  .refine((data) => data.passingMarks <= data.totalMarks, {
    path: ["passingMarks"],
    error: "Passing marks cannot exceed total marks.",
  });

export function normalizePortalPath(pathname: string): string {
  const stripped = pathname.replace(/^\/tenant\/[^/]+/, "");
  return stripped.length > 0 ? stripped : "/";
}

export function canAddStaffWithinPlan(
  currentActiveStaffCount: number,
  maxStaff: number | null | undefined
): { allowed: boolean; limit: number | null; remaining: number | null } {
  if (!maxStaff || maxStaff <= 0) {
    return { allowed: true, limit: null, remaining: null };
  }
  const remaining = Math.max(0, maxStaff - currentActiveStaffCount);
  return {
    allowed: currentActiveStaffCount < maxStaff,
    limit: maxStaff,
    remaining,
  };
}

export function canManageStaffTarget(params: {
  actorUserId: string;
  targetUserId: string;
  currentTargetRole: SchoolRole;
  currentTargetActive: boolean;
  nextRole: SchoolRole;
  nextActive: boolean;
  activeSchoolAdminCount: number;
}): { allowed: boolean; reason?: string } {
  const wasActiveAdmin =
    params.currentTargetActive && params.currentTargetRole === "school_admin";
  const willBeActiveAdmin =
    params.nextActive && params.nextRole === "school_admin";

  if (wasActiveAdmin && !willBeActiveAdmin && params.activeSchoolAdminCount <= 1) {
    return {
      allowed: false,
      reason:
        "At least one active Principal / School Admin must remain assigned to the campus.",
    };
  }

  if (
    params.actorUserId === params.targetUserId &&
    wasActiveAdmin &&
    !willBeActiveAdmin
  ) {
    return {
      allowed: false,
      reason:
        "You cannot deactivate or demote your own active School Admin account.",
    };
  }

  return { allowed: true };
}

export interface SetupChecklistItem {
  id: string;
  title: string;
  description: string;
  completed: boolean;
  href: string;
  actionLabel: string;
}

export function buildCampusSetupChecklist(input: {
  hasAddressAndPhone: boolean;
  hasCurrentYear: boolean;
  classesCount: number;
  sectionsCount: number;
  subjectsCount: number;
  staffCount: number;
}): SetupChecklistItem[] {
  return [
    {
      id: "campus",
      title: "Campus Profile & Shifts",
      description: "Verify EMIS/registration details, contact number, brand color, and shifts.",
      completed: input.hasAddressAndPhone,
      href: "/admin/settings",
      actionLabel: "Open Settings",
    },
    {
      id: "academics",
      title: "Classes, Sections & Academic Year",
      description: `${input.classesCount} classes and ${input.sectionsCount} sections configured for active shifts.`,
      completed: input.hasCurrentYear && input.classesCount > 0 && input.sectionsCount > 0,
      href: "/admin/academics",
      actionLabel: "Manage Academics",
    },
    {
      id: "subjects",
      title: "Subjects & Curriculum Mapping",
      description:
        input.subjectsCount > 0
          ? `${input.subjectsCount} subjects configured for timetable & marks entry.`
          : "Add school subjects or load standard Pakistani curriculum in one click.",
      completed: input.subjectsCount > 0,
      href: "/admin/academics?tab=subjects",
      actionLabel: "Setup Subjects",
    },
    {
      id: "staff",
      title: "Teachers & Fee Accountant Accounts",
      description:
        input.staffCount > 1
          ? `${input.staffCount} campus team members active across roles.`
          : "Create login accounts for Teachers and your Counter Cash Accountant.",
      completed: input.staffCount > 1,
      href: "/admin/staff",
      actionLabel: "Manage Staff",
    },
  ];
}

