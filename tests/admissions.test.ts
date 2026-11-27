import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  generateCertificatePdfBytes,
  generateCertificateQrSvg,
} from "@/lib/admissions/certificate-pdf";
import {
  BulkPromoteStudentsSchema,
  buildCertificateVerificationUrl,
  canAdmitStudentsWithinPlan,
  computeSuggestedSiblingDiscount,
  ConvertInquiryToStudentSchema,
  CreateInquirySchema,
  DirectAdmitStudentSchema,
  extractHighestSequenceNumber,
  findMatchingFamily,
  formatSequentialCode,
  RecordEntryTestSchema,
  resolveNextPromotionClass,
} from "@/lib/admissions/schemas";

const VALID_CLASS_ID = "11111111-1111-4111-8111-111111111111";
const VALID_NEXT_CLASS_ID = "22222222-2222-4222-8222-222222222222";
const VALID_STUDENT_ID = "33333333-3333-4333-8333-333333333333";
const VALID_INQUIRY_ID = "44444444-4444-4444-8444-444444444444";

describe("Module 2: Admissions, Kinship, Promotion & QR Certificates", () => {
  it("validates walk-in inquiry and rejects entry test obtainedMarks > totalMarks", () => {
    const validInq = CreateInquirySchema.safeParse({
      studentName: "Hamza Tariq",
      fatherName: "Tariq Mehmood",
      fatherCnic: "3520212345671",
      fatherPhone: "0300-1234567",
      desiredClassId: VALID_CLASS_ID,
      preferredShift: "morning",
    });
    expect(validInq.success).toBe(true);
    if (validInq.success) {
      expect(validInq.data.fatherCnic).toBe("35202-1234567-1");
    }

    const badTest = RecordEntryTestSchema.safeParse({
      inquiryId: VALID_INQUIRY_ID,
      status: "entry_test_passed",
      totalMarks: 50,
      obtainedMarks: 55,
    });
    expect(badTest.success).toBe(false);

    const okTest = RecordEntryTestSchema.safeParse({
      inquiryId: VALID_INQUIRY_ID,
      status: "entry_test_passed",
      totalMarks: 50,
      obtainedMarks: 44,
    });
    expect(okTest.success).toBe(true);
  });

  it("enforces Father CNIC format and Parent Portal email requirement on admission", () => {
    const direct = DirectAdmitStudentSchema.safeParse({
      studentName: "Ayesha Noor",
      dateOfBirth: "2016-05-12",
      gender: "female",
      bFormNo: "3520298765432",
      classId: VALID_CLASS_ID,
      shift: "evening",
      fatherName: "Tariq Mehmood",
      fatherCnic: "3520212345671",
      fatherPhone: "03211234567",
      siblingDiscountPercent: 10,
      createParentLogin: false,
    });
    expect(direct.success).toBe(true);
    if (direct.success) {
      expect(direct.data.fatherCnic).toBe("35202-1234567-1");
      expect(direct.data.bFormNo).toBe("35202-9876543-2");
    }

    const missingParentEmail = ConvertInquiryToStudentSchema.safeParse({
      inquiryId: VALID_INQUIRY_ID,
      studentName: "Ayesha Noor",
      dateOfBirth: "2016-05-12",
      gender: "female",
      classId: VALID_CLASS_ID,
      fatherName: "Tariq Mehmood",
      fatherCnic: "35202-1234567-1",
      fatherPhone: "03211234567",
      createParentLogin: true,
      parentEmail: "",
    });
    expect(missingParentEmail.success).toBe(false);
  });

  it("detects sibling kinship families by normalized CNIC first and phone second", () => {
    const families = [
      {
        id: "fam-1",
        father_cnic: "35202-1111111-1",
        father_phone: "+923001111111",
      },
      {
        id: "fam-2",
        father_cnic: "35202-2222222-2",
        father_phone: "+923212222222",
      },
    ];

    expect(findMatchingFamily(families, "3520222222222", "03001111111")?.id).toBe(
      "fam-2"
    );
    expect(findMatchingFamily(families, "", "0300-1111111")?.id).toBe("fam-1");
    expect(findMatchingFamily(families, "35202-9999999-9", "0333-9999999")).toBeNull();

    expect(computeSuggestedSiblingDiscount(1)).toBe(0);
    expect(computeSuggestedSiblingDiscount(2)).toBe(10);
    expect(computeSuggestedSiblingDiscount(3)).toBe(25);
  });

  it("resolves next promotion class by level_order and validates bulk promotion rules", () => {
    const classes = [
      { id: VALID_NEXT_CLASS_ID, name: "Grade 2", level_order: 2 },
      { id: VALID_CLASS_ID, name: "Grade 1", level_order: 1 },
    ];

    expect(resolveNextPromotionClass(classes, VALID_CLASS_ID)?.name).toBe("Grade 2");
    expect(resolveNextPromotionClass(classes, VALID_NEXT_CLASS_ID)).toBeNull();

    expect(
      BulkPromoteStudentsSchema.safeParse({
        fromClassId: VALID_CLASS_ID,
        targetMode: "promote",
        toClassId: "",
        studentIds: [VALID_STUDENT_ID],
      }).success
    ).toBe(false);

    expect(
      BulkPromoteStudentsSchema.safeParse({
        fromClassId: VALID_CLASS_ID,
        targetMode: "graduate",
        studentIds: [VALID_STUDENT_ID],
      }).success
    ).toBe(true);
  });

  it("extracts sequence numbers accurately and enforces student plan limits", () => {
    const next = extractHighestSequenceNumber(
      ["ADM-2025-0099", "ADM-2026-0001", "ADM-2026-0014", "BAD"],
      "ADM-2026-"
    );
    expect(next).toBe(14);
    expect(formatSequentialCode("ADM", 2026, next + 1)).toBe("ADM-2026-0015");

    expect(canAdmitStudentsWithinPlan(249, 1, 250).allowed).toBe(true);
    expect(canAdmitStudentsWithinPlan(250, 1, 250).allowed).toBe(false);
    expect(canAdmitStudentsWithinPlan(999, 1, null).allowed).toBe(true);
  });

  it("generates real QR SVG markup and valid A4 PDF bytes for certificates", async () => {
    const verifyUrl = buildCertificateVerificationUrl(
      "abcdef1234567890abcdef1234567890",
      "localhost:3000",
      "http"
    );
    expect(verifyUrl).toBe(
      "http://localhost:3000/verify/abcdef1234567890abcdef1234567890"
    );

    const svg = await generateCertificateQrSvg(verifyUrl);
    expect(svg).toContain("<svg");
    expect(svg).toContain("</svg>");

    const pdfBytes = await generateCertificatePdfBytes({
      certificateNo: "SLC-2026-0001",
      certificateType: "slc",
      issueDate: "2026-11-25",
      verificationToken: "abcdef1234567890abcdef1234567890",
      verificationUrl: verifyUrl,
      conductRating: "Very Good",
      lastClassName: "Grade 5",
      remarks: "All dues cleared.",
      revokedAt: null,
      schoolName: "Al-Noor Public School",
      schoolCity: "Lahore",
      schoolProvince: "Punjab",
      schoolAddress: "14-B Model Town",
      schoolPhone: "+923001234567",
      schoolRegNo: "BISE-LHR-991",
      schoolEmisCode: "EMIS-35202-11",
      schoolPrimaryColor: "#0f766e",
      studentName: "Ayesha Noor",
      admissionNo: "ADM-2026-0001",
      dateOfBirth: "2016-05-12",
      admissionDate: "2024-04-01",
      bFormNo: "35202-9876543-2",
      fatherName: "Tariq Mehmood",
      fatherCnic: "35202-1234567-1",
    });

    const header = Buffer.from(pdfBytes.slice(0, 5)).toString("ascii");
    expect(header).toBe("%PDF-");
    expect(pdfBytes.length).toBeGreaterThan(2000);
  });
});

