import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  CODE128_PATTERNS,
  encodeCode128B,
  renderCode128SvgDataUri,
} from "@/lib/fees/barcode";
import { generateChallanPdfBytes } from "@/lib/fees/challan-pdf";
import {
  buildChallanBarcodeValue,
  CollectCashPaymentSchema,
  computeChallanDueDate,
  computeVoucherAmounts,
  FeeStructureSchema,
  formatBillingMonthLabel,
  GenerateMonthlyChallansSchema,
  resolveVoucherStatus,
  StudentScholarshipSchema,
} from "@/lib/fees/schemas";
import {
  computeWebhookSignatureHex,
  verifyWebhookSignatureHex,
} from "@/lib/fees/webhook";

const ID_1 = "11111111-1111-4111-8111-111111111111";
const ID_2 = "22222222-2222-4222-8222-222222222222";
const ID_3 = "33333333-3333-4333-8333-333333333333";

describe("Module 3: Fees, Barcodes, Scholarships, Challans & Webhooks", () => {
  it("validates Code 128-B pattern table integrity and renders SVG barcode", () => {
    expect(CODE128_PATTERNS.length).toBe(107);
    for (let i = 0; i < 106; i++) {
      const sum = Array.from(CODE128_PATTERNS[i]!).reduce(
        (acc, ch) => acc + Number(ch),
        0
      );
      expect(sum).toBe(11);
    }
    const stopSum = Array.from(CODE128_PATTERNS[106]!).reduce(
      (acc, ch) => acc + Number(ch),
      0
    );
    expect(stopSum).toBe(13);

    const enc = encodeCode128B("AMD-A1B2C3-202611-0001");
    expect(enc.bars.length).toBeGreaterThan(20);
    expect(enc.totalModules).toBe((enc.normalizedText.length + 3) * 11 + 2 + 20);

    const { svg } = renderCode128SvgDataUri("AMD-A1B2C3-202611-0001");
    expect(svg).toContain("<svg");
    expect(svg).toContain("<rect");
  });

  it("computes scholarships, sibling kinship discounts, arrears, and net payable accurately", () => {
    const calc = computeVoucherAmounts({
      items: [
        { feeHeadId: ID_1, description: "Monthly Tuition Fee", amountPkr: 5000 },
        { feeHeadId: ID_2, description: "Computer Lab Fee", amountPkr: 1000 },
      ],
      scholarships: [
        {
          discount_mode: "percent",
          discount_value: 20,
          applies_to_fee_head_id: ID_1, // 20% of 5000 = 1000
          is_active: true,
        },
        {
          discount_mode: "fixed_pkr",
          discount_value: 500,
          applies_to_fee_head_id: null, // 500 on full fee
          is_active: true,
        },
        {
          discount_mode: "percent",
          discount_value: 50,
          applies_to_fee_head_id: null,
          is_active: false, // paused scholarship ignored
        },
      ],
      siblingDiscountPercent: 10, // 10% of remaining (6000 - 1500 = 4500) = 450
      arrearsPkr: 2000,
      lateFeePkr: 200,
      writeOffPkr: 100,
      paidAmountPkr: 1500,
    });

    expect(calc.subtotalPkr).toBe(6000);
    expect(calc.scholarshipDiscountPkr).toBe(1500);
    expect(calc.siblingDiscountPkr).toBe(450);
    expect(calc.discountPkr).toBe(1950);
    expect(calc.totalPayablePkr).toBe(6150); // 6000 - 1950 + 2000 + 200 - 100
    expect(calc.remainingDuePkr).toBe(4650);
  });

  it("resolves challan statuses across unpaid, partial, paid, overdue, and cancelled", () => {
    expect(
      resolveVoucherStatus({
        totalPayablePkr: 5000,
        paidAmountPkr: 0,
        dueDate: "2026-11-28",
        todayIso: "2026-11-25",
      })
    ).toBe("unpaid");

    expect(
      resolveVoucherStatus({
        totalPayablePkr: 5000,
        paidAmountPkr: 0,
        dueDate: "2026-11-20",
        todayIso: "2026-11-25",
      })
    ).toBe("overdue");

    expect(
      resolveVoucherStatus({
        totalPayablePkr: 5000,
        paidAmountPkr: 2500,
        dueDate: "2026-11-20",
        todayIso: "2026-11-25",
      })
    ).toBe("partial");

    expect(
      resolveVoucherStatus({
        totalPayablePkr: 5000,
        paidAmountPkr: 5000,
        dueDate: "2026-11-20",
        todayIso: "2026-11-25",
      })
    ).toBe("paid");

    expect(
      resolveVoucherStatus({
        totalPayablePkr: 5000,
        paidAmountPkr: 0,
        dueDate: "2026-11-20",
        todayIso: "2026-11-25",
        currentStatus: "cancelled",
      })
    ).toBe("cancelled");
  });

  it("validates Pakistani fee schemas, due date clamping, and barcode formatting", () => {
    expect(computeChallanDueDate("2026-11", 10)).toBe("2026-11-10");
    expect(computeChallanDueDate("2026-02", 31)).toBe("2026-02-28");
    expect(formatBillingMonthLabel("2026-11-01")).toBe("November 2026");

    const barcode = buildChallanBarcodeValue(
      "a1b2c3d4-0000-0000-0000-000000000000",
      "202611",
      7
    );
    expect(barcode).toBe("AMD-A1B2C3-202611-0007");

    expect(
      StudentScholarshipSchema.safeParse({
        studentId: ID_1,
        title: "Merit 120%",
        discountMode: "percent",
        discountValue: 120,
      }).success
    ).toBe(false);

    expect(
      FeeStructureSchema.safeParse({
        academicYearId: ID_1,
        classId: ID_2,
        feeHeadId: ID_3,
        amountPkr: 4500,
        dueDayOfMonth: 10,
        lateFeePkr: 200,
      }).success
    ).toBe(true);

    expect(
      GenerateMonthlyChallansSchema.safeParse({
        academicYearId: ID_1,
        billingMonth: "2026-11",
        scope: "class",
        classId: "",
        includeFrequencies: ["monthly"],
      }).success
    ).toBe(false);

    expect(
      CollectCashPaymentSchema.safeParse({
        voucherId: ID_1,
        amountPkr: 2500,
        paymentMethod: "cash",
      }).success
    ).toBe(true);
  });

  it("verifies HMAC-SHA256 webhook signatures cleanly", () => {
    const payload = JSON.stringify({
      barcodeValue: "AMD-A1B2C3-202611-0001",
      gatewayTxnRef: "JC-990011",
      amountPkr: 4500,
    });
    const secret = "super_secret_key_123";
    const sig = computeWebhookSignatureHex(payload, secret);

    expect(verifyWebhookSignatureHex(payload, secret, sig)).toBe(true);
    expect(verifyWebhookSignatureHex(payload, secret, `sha256=${sig}`)).toBe(
      true
    );
    expect(verifyWebhookSignatureHex(payload + " ", secret, sig)).toBe(false);
    expect(verifyWebhookSignatureHex(payload, "wrong_secret", sig)).toBe(false);
  });

  it("generates dual-copy barcoded A4 PDF challans via pdf-lib", async () => {
    const pdfBytes = await generateChallanPdfBytes({
      challanNo: "CHL-2026-0001",
      barcodeValue: "AMD-A1B2C3-202611-0001",
      billingMonth: "2026-11-01",
      issueDate: "2026-11-01",
      dueDate: "2026-11-10",
      status: "partial",
      subtotalPkr: 6000,
      discountPkr: 600,
      arrearsPkr: 1000,
      lateFeePkr: 0,
      writeOffPkr: 0,
      totalPayablePkr: 6400,
      paidAmountPkr: 2400,
      notes: null,
      schoolName: "Al-Noor Grammar School",
      schoolCity: "Lahore",
      schoolProvince: "Punjab",
      schoolPhone: "+923001234567",
      schoolAddress: "14-B Model Town",
      schoolPrimaryColor: "#0f766e",
      studentName: "Hamza Tariq",
      admissionNo: "ADM-2026-0001",
      className: "Grade 1",
      sectionName: "Rose",
      fatherName: "Tariq Mehmood",
      fatherCnic: "35202-1234567-1",
      familyCode: "FAM-2026-0001",
      items: [
        { description: "Monthly Tuition Fee", amount_pkr: 5000 },
        { description: "Computer Lab Fee", amount_pkr: 1000 },
      ],
    });

    const header = Buffer.from(pdfBytes.slice(0, 5)).toString("ascii");
    expect(header).toBe("%PDF-");
    expect(pdfBytes.length).toBeGreaterThan(3000);
  });
});

