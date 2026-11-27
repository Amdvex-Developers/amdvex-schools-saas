import "server-only";
import { PDFDocument, StandardFonts, rgb, type RGB } from "pdf-lib";
import QRCode from "qrcode";
import type { CertificateType } from "@/types/database";

const CERTIFICATE_HEADINGS: Record<CertificateType, string> = {
  slc: "SCHOOL LEAVING CERTIFICATE (SLC)",
  character: "CHARACTER CERTIFICATE",
  bonafide: "BONAFIDE STUDENT CERTIFICATE",
};

function parseHexRgb(hex: string): RGB {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : "#0f766e";
  const r = Number.parseInt(clean.slice(1, 3), 16) / 255;
  const g = Number.parseInt(clean.slice(3, 5), 16) / 255;
  const b = Number.parseInt(clean.slice(5, 7), 16) / 255;
  return rgb(r, g, b);
}

function wrapLines(text: string, maxCharsPerLine: number): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxCharsPerLine) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export interface CertificatePdfInput {
  certificateNo: string;
  certificateType: CertificateType;
  issueDate: string;
  verificationToken: string;
  verificationUrl: string;
  conductRating: string | null;
  lastClassName: string | null;
  remarks: string | null;
  revokedAt: string | null;
  schoolName: string;
  schoolCity: string;
  schoolProvince: string;
  schoolAddress: string | null;
  schoolPhone: string | null;
  schoolRegNo: string | null;
  schoolEmisCode: string | null;
  schoolPrimaryColor: string;
  studentName: string;
  admissionNo: string;
  dateOfBirth: string;
  admissionDate: string;
  bFormNo: string | null;
  fatherName: string;
  fatherCnic: string;
}

export async function generateCertificateQrSvg(
  verificationUrl: string
): Promise<string> {
  return QRCode.toString(verificationUrl, {
    type: "svg",
    margin: 1,
    width: 140,
    color: {
      dark: "#0f172a",
      light: "#ffffff",
    },
  });
}

export async function generateCertificatePdfBytes(
  input: CertificatePdfInput
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595.28, 841.89]); // A4 portrait
  const { width, height } = page.getSize();

  const fontSerifBold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
  const fontSerif = await pdfDoc.embedFont(StandardFonts.TimesRoman);
  const fontSans = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontSansBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const accent = parseHexRgb(input.schoolPrimaryColor);
  const ink = rgb(0.06, 0.09, 0.16);
  const muted = rgb(0.35, 0.4, 0.48);
  const borderLight = rgb(0.84, 0.87, 0.91);

  // Outer & inner decorative A4 certificate borders
  page.drawRectangle({
    x: 28,
    y: 28,
    width: width - 56,
    height: height - 56,
    borderColor: accent,
    borderWidth: 2.5,
  });
  page.drawRectangle({
    x: 35,
    y: 35,
    width: width - 70,
    height: height - 70,
    borderColor: borderLight,
    borderWidth: 1,
  });

  // Top Header Band
  page.drawRectangle({
    x: 36,
    y: height - 150,
    width: width - 72,
    height: 114,
    color: rgb(0.97, 0.98, 0.99),
  });

  const drawCentered = (
    text: string,
    yPos: number,
    font: typeof fontSerifBold,
    size: number,
    color: RGB
  ) => {
    const textWidth = font.widthOfTextAtSize(text, size);
    page.drawText(text, {
      x: Math.max(48, (width - textWidth) / 2),
      y: yPos,
      size,
      font,
      color,
    });
  };

  drawCentered(input.schoolName.toUpperCase(), height - 78, fontSerifBold, 20, accent);

  const locationParts = [
    input.schoolAddress,
    `${input.schoolCity}, ${input.schoolProvince}`,
  ].filter(Boolean);
  drawCentered(locationParts.join(" • "), height - 100, fontSans, 9.5, muted);

  const metaParts = [
    input.schoolRegNo ? `Reg No: ${input.schoolRegNo}` : null,
    input.schoolEmisCode ? `EMIS: ${input.schoolEmisCode}` : null,
    input.schoolPhone ? `Tel: ${input.schoolPhone}` : null,
  ].filter(Boolean);
  if (metaParts.length > 0) {
    drawCentered(metaParts.join("  |  "), height - 116, fontSans, 9, muted);
  }

  // Title Banner
  page.drawRectangle({
    x: 95,
    y: height - 196,
    width: width - 190,
    height: 30,
    color: accent,
  });
  drawCentered(
    CERTIFICATE_HEADINGS[input.certificateType],
    height - 186,
    fontSansBold,
    12,
    rgb(1, 1, 1)
  );

  // Reference & Issue Date Row
  page.drawText(`Certificate No: ${input.certificateNo}`, {
    x: 56,
    y: height - 230,
    size: 10,
    font: fontSansBold,
    color: ink,
  });
  const dateLabel = `Date of Issue: ${input.issueDate}`;
  const dateWidth = fontSansBold.widthOfTextAtSize(dateLabel, 10);
  page.drawText(dateLabel, {
    x: width - 56 - dateWidth,
    y: height - 230,
    size: 10,
    font: fontSansBold,
    color: ink,
  });

  if (input.revokedAt) {
    drawCentered(
      `[ REVOKED CERTIFICATE — ${input.revokedAt.slice(0, 10)} ]`,
      height - 252,
      fontSansBold,
      11,
      rgb(0.82, 0.14, 0.14)
    );
  }

  // Narrative Certificate Body
  const classText = input.lastClassName || "enrolled class";
  const bodyByType: Record<CertificateType, string> = {
    slc: `This is to certify that ${input.studentName}, son/daughter of Mr. ${input.fatherName}, bearing Admission No. ${input.admissionNo}, was a bona fide student of ${input.schoolName} in ${classText} from ${input.admissionDate}. All school dues up to the date of leaving have been cleared. He/She is permitted to leave the institution.`,
    character: `This is to certify that ${input.studentName}, son/daughter of Mr. ${input.fatherName}, bearing Admission No. ${input.admissionNo}, has studied at ${input.schoolName} in ${classText}. During his/her stay at this institution, his/her general behavior, discipline, and moral character were found to be "${input.conductRating || "Good"}".`,
    bonafide: `This is to certify that ${input.studentName}, son/daughter of Mr. ${input.fatherName}, bearing Admission No. ${input.admissionNo}, is a bona fide regular student of ${input.schoolName} currently studying in ${classText}. This certificate is issued upon request for official record purposes.`,
  };

  let cursorY = height - 280;
  for (const line of wrapLines(bodyByType[input.certificateType], 76)) {
    page.drawText(line, {
      x: 56,
      y: cursorY,
      size: 11.5,
      font: fontSerif,
      color: ink,
    });
    cursorY -= 19;
  }

  // Structured Particulars Box
  cursorY -= 16;
  const rows: Array<[string, string]> = [
    ["Student Full Name", input.studentName],
    ["Father Name", input.fatherName],
    ["Father CNIC", input.fatherCnic],
    ["Admission No.", input.admissionNo],
    ["Date of Birth", input.dateOfBirth],
    ["Student B-Form", input.bFormNo || "—"],
    ["Class / Last Class", input.lastClassName || "—"],
    ["Conduct / Character", input.conductRating || "Good"],
  ];

  const boxHeight = rows.length * 24 + 14;
  page.drawRectangle({
    x: 56,
    y: cursorY - boxHeight,
    width: width - 112,
    height: boxHeight,
    borderColor: borderLight,
    borderWidth: 1,
    color: rgb(0.99, 0.995, 1),
  });

  let rowY = cursorY - 22;
  for (const [label, value] of rows) {
    page.drawText(label, {
      x: 70,
      y: rowY,
      size: 9.5,
      font: fontSansBold,
      color: muted,
    });
    page.drawText(value, {
      x: 225,
      y: rowY,
      size: 10,
      font: fontSans,
      color: ink,
    });
    rowY -= 24;
  }

  cursorY -= boxHeight + 22;
  if (input.remarks) {
    page.drawText("Remarks:", {
      x: 56,
      y: cursorY,
      size: 9.5,
      font: fontSansBold,
      color: muted,
    });
    let remY = cursorY - 15;
    for (const line of wrapLines(input.remarks, 84)) {
      page.drawText(line, {
        x: 56,
        y: remY,
        size: 10,
        font: fontSans,
        color: ink,
      });
      remY -= 14;
    }
  }

  // QR Verification Block (Bottom Left)
  const qrBuffer = await QRCode.toBuffer(input.verificationUrl, {
    type: "png",
    width: 240,
    margin: 1,
  });
  const qrImage = await pdfDoc.embedPng(qrBuffer);
  page.drawImage(qrImage, {
    x: 56,
    y: 66,
    width: 88,
    height: 88,
  });
  page.drawText("Scan QR to verify authenticity online", {
    x: 154,
    y: 132,
    size: 8.5,
    font: fontSansBold,
    color: accent,
  });
  page.drawText(`Token: ${input.verificationToken}`, {
    x: 154,
    y: 117,
    size: 8,
    font: fontSans,
    color: muted,
  });
  for (const [idx, uLine] of wrapLines(input.verificationUrl, 46).entries()) {
    page.drawText(uLine, {
      x: 154,
      y: 103 - idx * 11,
      size: 7.5,
      font: fontSans,
      color: muted,
    });
  }

  // Signature Blocks (Bottom Right)
  page.drawLine({
    start: { x: width - 200, y: 92 },
    end: { x: width - 56, y: 92 },
    thickness: 1,
    color: muted,
  });
  page.drawText("Principal / Authorized Signatory", {
    x: width - 196,
    y: 78,
    size: 8.5,
    font: fontSansBold,
    color: ink,
  });

  return pdfDoc.save();
}

