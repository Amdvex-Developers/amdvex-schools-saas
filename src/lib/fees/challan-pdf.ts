import "server-only";
import { PDFDocument, StandardFonts, rgb, type RGB } from "pdf-lib";
import { encodeCode128B } from "@/lib/fees/barcode";
import { formatBillingMonthLabel, VOUCHER_STATUS_LABELS } from "@/lib/fees/schemas";
import type { FeeVoucherItem, VoucherStatus } from "@/types/database";

export interface ChallanPdfInput {
  challanNo: string;
  barcodeValue: string;
  billingMonth: string;
  issueDate: string;
  dueDate: string;
  status: VoucherStatus;
  subtotalPkr: number;
  discountPkr: number;
  arrearsPkr: number;
  lateFeePkr: number;
  writeOffPkr: number;
  totalPayablePkr: number;
  paidAmountPkr: number;
  notes: string | null;
  schoolName: string;
  schoolCity: string;
  schoolProvince: string;
  schoolPhone: string | null;
  schoolAddress: string | null;
  schoolPrimaryColor: string;
  studentName: string;
  admissionNo: string;
  className: string;
  sectionName: string | null;
  fatherName: string;
  fatherCnic: string;
  familyCode: string;
  items: Array<Pick<FeeVoucherItem, "description" | "amount_pkr">>;
}

function parseHexRgb(hex: string): RGB {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : "#0f766e";
  const r = Number.parseInt(clean.slice(1, 3), 16) / 255;
  const g = Number.parseInt(clean.slice(3, 5), 16) / 255;
  const b = Number.parseInt(clean.slice(5, 7), 16) / 255;
  return rgb(r, g, b);
}

function fmtPkr(n: number): string {
  return `PKR ${Math.round(Number(n) || 0).toLocaleString("en-US")}`;
}

export async function generateChallanPdfBytes(
  input: ChallanPdfInput
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595.28, 841.89]); // A4 portrait
  const { width, height } = page.getSize();

  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontMono = await pdfDoc.embedFont(StandardFonts.Courier);

  const accent = parseHexRgb(input.schoolPrimaryColor);
  const ink = rgb(0.06, 0.09, 0.16);
  const muted = rgb(0.38, 0.44, 0.52);
  const border = rgb(0.82, 0.86, 0.9);
  const softBg = rgb(0.97, 0.98, 0.99);

  const barcode = encodeCode128B(input.barcodeValue);
  const remainingDue = Math.max(0, input.totalPayablePkr - input.paidAmountPkr);
  const monthLabel = formatBillingMonthLabel(input.billingMonth);

  const copies = ["SCHOOL / BANK COPY", "PARENT / STUDENT COPY"] as const;
  const copyHeight = 380;

  copies.forEach((copyTitle, copyIdx) => {
    const topY = copyIdx === 0 ? height - 24 : height / 2 - 14;
    const bottomY = topY - copyHeight;

    // Outer copy frame
    page.drawRectangle({
      x: 28,
      y: bottomY,
      width: width - 56,
      height: copyHeight,
      borderColor: border,
      borderWidth: 1.2,
    });

    // Header band
    page.drawRectangle({
      x: 28,
      y: topY - 48,
      width: width - 56,
      height: 48,
      color: softBg,
      borderColor: border,
      borderWidth: 0.75,
    });

    page.drawText(input.schoolName.toUpperCase(), {
      x: 40,
      y: topY - 22,
      size: 12,
      font: fontBold,
      color: accent,
    });
    page.drawText(
      [input.schoolAddress, `${input.schoolCity}, ${input.schoolProvince}`, input.schoolPhone]
        .filter(Boolean)
        .join(" • "),
      {
        x: 40,
        y: topY - 37,
        size: 8,
        font: fontRegular,
        color: muted,
      }
    );

    // Copy badge
    const badgeW = 140;
    page.drawRectangle({
      x: width - 38 - badgeW,
      y: topY - 34,
      width: badgeW,
      height: 20,
      color: accent,
    });
    page.drawText(copyTitle, {
      x: width - 32 - badgeW + 6,
      y: topY - 27,
      size: 7.8,
      font: fontBold,
      color: rgb(1, 1, 1),
    });

    // Challan metadata strip
    let y = topY - 68;
    const leftPairs: Array<[string, string]> = [
      ["Challan No", input.challanNo],
      ["Student", `${input.studentName} (${input.admissionNo})`],
      [
        "Class / Sec",
        `${input.className}${input.sectionName ? ` - ${input.sectionName}` : ""}`,
      ],
      ["Father / CNIC", `${input.fatherName} (${input.fatherCnic})`],
    ];
    const rightPairs: Array<[string, string]> = [
      ["Billing Month", monthLabel],
      ["Issue Date", input.issueDate],
      ["Due Date", input.dueDate],
      ["Status", VOUCHER_STATUS_LABELS[input.status]],
    ];

    for (let i = 0; i < leftPairs.length; i++) {
      const [ll, lv] = leftPairs[i]!;
      const [rl, rv] = rightPairs[i]!;
      page.drawText(`${ll}:`, { x: 40, y, size: 8.2, font: fontBold, color: muted });
      page.drawText(lv, { x: 112, y, size: 8.5, font: fontRegular, color: ink });
      page.drawText(`${rl}:`, { x: 350, y, size: 8.2, font: fontBold, color: muted });
      page.drawText(rv, { x: 424, y, size: 8.5, font: fontBold, color: ink });
      y -= 15;
    }

    // Fee Breakdown Table
    y -= 6;
    page.drawLine({
      start: { x: 40, y },
      end: { x: width - 40, y },
      thickness: 0.8,
      color: border,
    });
    y -= 14;
    page.drawText("Fee Particulars", { x: 42, y, size: 8.5, font: fontBold, color: muted });
    page.drawText("Amount", { x: width - 105, y, size: 8.5, font: fontBold, color: muted });
    y -= 12;

    const displayedItems = input.items.slice(0, 6);
    for (const item of displayedItems) {
      page.drawText(item.description, { x: 42, y, size: 8.5, font: fontRegular, color: ink });
      page.drawText(fmtPkr(item.amount_pkr), {
        x: width - 115,
        y,
        size: 8.5,
        font: fontRegular,
        color: ink,
      });
      y -= 13;
    }
    if (input.items.length > 6) {
      page.drawText(`+ ${input.items.length - 6} additional fee item(s)`, {
        x: 42,
        y,
        size: 7.5,
        font: fontRegular,
        color: muted,
      });
      y -= 12;
    }

    const summaryRows: Array<[string, number, boolean]> = [
      ["Discounts / Kinship & Scholarship", -input.discountPkr, false],
      ["Carried-Forward Arrears", input.arrearsPkr, false],
      ["Late Fee / Write-off Net", input.lateFeePkr - input.writeOffPkr, false],
      ["Paid So Far", -input.paidAmountPkr, false],
      ["NET PAYABLE DUE", remainingDue, true],
    ];

    const summaryY = bottomY + 132;
    page.drawLine({
      start: { x: 40, y: summaryY + 10 },
      end: { x: width - 40, y: summaryY + 10 },
      thickness: 0.7,
      color: border,
    });

    let sy = summaryY - 3;
    for (const [label, amt, highlight] of summaryRows) {
      if (amt === 0 && !highlight) continue;
      page.drawText(label, {
        x: 42,
        y: sy,
        size: highlight ? 9.5 : 8.2,
        font: highlight ? fontBold : fontRegular,
        color: highlight ? accent : muted,
      });
      page.drawText(amt < 0 ? `- ${fmtPkr(Math.abs(amt))}` : fmtPkr(amt), {
        x: width - 115,
        y: sy,
        size: highlight ? 9.5 : 8.2,
        font: fontBold,
        color: highlight ? ink : muted,
      });
      sy -= 13.5;
    }

    // Embedded Code 128-B Barcode (Bottom Left)
    const barcodeBoxW = 210;
    const moduleW = barcodeBoxW / barcode.totalModules;
    const barcodeX = 40;
    const barcodeY = bottomY + 26;
    const barcodeH = 34;

    for (const bar of barcode.bars) {
      page.drawRectangle({
        x: barcodeX + bar.x * moduleW,
        y: barcodeY,
        width: bar.width * moduleW,
        height: barcodeH,
        color: ink,
      });
    }
    page.drawText(barcode.normalizedText, {
      x: barcodeX + 12,
      y: bottomY + 13,
      size: 7.5,
      font: fontMono,
      color: ink,
    });

    // Payment instructions & Stamp Box (Bottom Right)
    page.drawText(
      "Pay at School Cash Counter, JazzCash, EasyPaisa or IBFT.",
      {
        x: 270,
        y: bottomY + 46,
        size: 7.8,
        font: fontRegular,
        color: muted,
      }
    );
    page.drawText(
      `Family Code: ${input.familyCode} • Scan barcode at POS counter`,
      {
        x: 270,
        y: bottomY + 34,
        size: 7.8,
        font: fontRegular,
        color: muted,
      }
    );
    page.drawLine({
      start: { x: width - 170, y: bottomY + 24 },
      end: { x: width - 40, y: bottomY + 24 },
      thickness: 0.8,
      color: muted,
    });
    page.drawText("Accountant / Stamp", {
      x: width - 150,
      y: bottomY + 13,
      size: 7.5,
      font: fontBold,
      color: muted,
    });

    // Perforated cut line between copies
    if (copyIdx === 0) {
      const cutY = height / 2 - 4;
      for (let x = 28; x < width - 28; x += 10) {
        page.drawLine({
          start: { x, y: cutY },
          end: { x: Math.min(width - 28, x + 5), y: cutY },
          thickness: 0.7,
          color: border,
        });
      }
    }
  });

  return pdfDoc.save();
}

