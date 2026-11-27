import { describe, expect, it } from "vitest";
import {
  AcademicYearSchema,
  AssignClassSubjectSchema,
  buildCampusSetupChecklist,
  canAddStaffWithinPlan,
  canManageStaffTarget,
  CreateStaffMemberSchema,
  normalizePortalPath,
  SchoolClassSchema,
  UpdateCampusProfileSchema,
} from "@/lib/school-admin/schemas";

describe("School Admin Portal Validation & Domain Rules", () => {
  it("normalizes tenant rewrite paths consistently for active sidebar highlighting", () => {
    expect(normalizePortalPath("/admin/academics")).toBe("/admin/academics");
    expect(normalizePortalPath("/tenant/digital-skill-spot/admin/academics")).toBe(
      "/admin/academics"
    );
    expect(normalizePortalPath("/tenant/al-noor/admin")).toBe("/admin");
  });

  it("validates Pakistani campus profile updates and rejects invalid shifts or colors", () => {
    const valid = UpdateCampusProfileSchema.safeParse({
      name: "Digital Skill Spot School",
      shortName: "DSS",
      city: "Lahore",
      province: "Punjab",
      address: "14-B Model Town Link Road",
      phone: "0300-1234567",
      email: "office@dss.edu.pk",
      primaryColor: "#0f766e",
      shiftsEnabled: ["morning", "evening"],
    });
    expect(valid.success).toBe(true);

    const noShifts = UpdateCampusProfileSchema.safeParse({
      name: "Digital Skill Spot School",
      city: "Lahore",
      province: "Punjab",
      primaryColor: "#0f766e",
      shiftsEnabled: [],
    });
    expect(noShifts.success).toBe(false);

    expect(
      UpdateCampusProfileSchema.safeParse({
        name: "Digital Skill Spot School",
        city: "Lahore",
        province: "Punjab",
        primaryColor: "#0f766e",
        shiftsEnabled: ["morning"],
        logoUrl: "javascript:alert(1)",
      }).success
    ).toBe(false);

    expect(
      UpdateCampusProfileSchema.safeParse({
        name: "Digital Skill Spot School",
        city: "Lahore",
        province: "Punjab",
        primaryColor: "#0f766e",
        shiftsEnabled: ["morning"],
        logoUrl: "tenants/11111111-1111-4111-8111-111111111111/school-logos/logo-1.png",
      }).success
    ).toBe(true);
  });

  it("restricts assignable staff roles and normalizes Pakistani CNIC", () => {
    const teacher = CreateStaffMemberSchema.safeParse({
      fullName: "Ustad Tariq",
      email: "tariq@dss.edu.pk",
      phone: "03211234567",
      cnic: "3520212345671",
      role: "teacher",
      designation: "Senior Math Teacher",
      password: "Password123",
    });
    expect(teacher.success).toBe(true);
    if (teacher.success) {
      expect(teacher.data.cnic).toBe("35202-1234567-1");
    }

    const forbiddenRole = CreateStaffMemberSchema.safeParse({
      fullName: "Invalid Escalation",
      email: "sa@dss.edu.pk",
      phone: "0300-1234567",
      role: "super_admin",
    });
    expect(forbiddenRole.success).toBe(false);
  });

  it("enforces staff quota limits and protects the last active School Admin", () => {
    expect(canAddStaffWithinPlan(24, 25)).toEqual({
      allowed: true,
      limit: 25,
      remaining: 1,
    });
    expect(canAddStaffWithinPlan(25, 25)).toEqual({
      allowed: false,
      limit: 25,
      remaining: 0,
    });

    expect(
      canManageStaffTarget({
        actorUserId: "u1",
        targetUserId: "u1",
        currentTargetRole: "school_admin",
        currentTargetActive: true,
        nextRole: "teacher",
        nextActive: true,
        activeSchoolAdminCount: 1,
      }).allowed
    ).toBe(false);

    expect(
      canManageStaffTarget({
        actorUserId: "u1",
        targetUserId: "u2",
        currentTargetRole: "teacher",
        currentTargetActive: true,
        nextRole: "accountant",
        nextActive: true,
        activeSchoolAdminCount: 1,
      }).allowed
    ).toBe(true);
  });

  it("validates academic year date ordering, classes, and subject passing marks", () => {
    expect(
      AcademicYearSchema.safeParse({
        name: "2026-2027",
        startDate: "2026-04-01",
        endDate: "2026-03-01",
        isCurrent: true,
      }).success
    ).toBe(false);

    expect(
      SchoolClassSchema.safeParse({
        name: "Class 9 (Science)",
        levelOrder: 12,
        defaultMonthlyFeePkr: 5500,
      }).success
    ).toBe(true);

    expect(
      AssignClassSubjectSchema.safeParse({
        classId: "11111111-1111-4111-8111-111111111111",
        subjectId: "22222222-2222-4222-8222-222222222222",
        totalMarks: 75,
        passingMarks: 80,
      }).success
    ).toBe(false);
  });

  it("computes campus setup checklist completion accurately", () => {
    const items = buildCampusSetupChecklist({
      hasAddressAndPhone: false,
      hasCurrentYear: true,
      classesCount: 13,
      sectionsCount: 26,
      subjectsCount: 0,
      staffCount: 1,
    });
    expect(items.find((i) => i.id === "campus")?.completed).toBe(false);
    expect(items.find((i) => i.id === "academics")?.completed).toBe(true);
    expect(items.find((i) => i.id === "subjects")?.completed).toBe(false);
    expect(items.find((i) => i.id === "staff")?.completed).toBe(false);
  });
});

