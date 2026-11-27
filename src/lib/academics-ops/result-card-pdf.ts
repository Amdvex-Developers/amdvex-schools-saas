import "server-only";
import { PDFDocument, StandardFonts, rgb, type RGB } from "pdf-lib";

export interface ResultCardSubjectLine {
  subjectName: string;
  maxMarks: number;
  obtainedMarks: number | null;
  isAbsent: boolean;
  remarks: string | null;
}

export interface ResultCardPdfInput {
  schoolName: string;
  schoolCity: string;
  schoolProvince: string;
  schoolAddress: string | null;
  schoolPhone: string | null;
  schoolPrimaryColor: string;
  termName: string;
  academicYearName: string;
  studentName: string;
  admissionNo: string;
  fatherName: string;
  className: string;
  sectionName: string | null;
  totalMarks: number;
  obtainedMarks: number;
  percentage: number;
  grade: string;
  classPosition: number | null;
  totalClassStudents: number;
  attendancePercentage: number | null;
  teacherNarrativeRemarks: string | null;
  subjects: ResultCardSubjectLine[];
}

function parseHexRgb(hex: string): RGB {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : "#0f766e";
  return rgb(
    Number.parseInt(clean.slice(1, 3), 16) / 255,
    Number.parseInt(clean.slice(3, 5), 16) / 255,
    Number.parseInt(clean.slice(5, 7), 16) / 255
  );
}

function wrapLines(text: string, maxChars: number): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    if (!line) {
      line = word;
    } else if (line.length + 1 + word.length <= maxChars) {
      line += ` ${word}`;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export async function generateResultCardsPdfBytes(
  cards: ResultCardPdfInput[]
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const ink = rgb(0.06, 0.09, 0.16);
  const muted = rgb(0.36, 0.42, 0.5);
  const border = rgb(0.82, 0.86, 0.9);
  const rowBg = rgb(0.97, 0.98, 0.99);

  for (const card of cards) {
    const page = pdfDoc.addPage([595.28, 841.89]); // A4 portrait
    const { width, height } = page.getSize();
    const accent = parseHexRgb(card.schoolPrimaryColor);

    // Outer frame
    page.drawRectangle({
      x: 28,
      y: 28,
      width: width - 56,
      height: height - 56,
      borderColor: accent,
      borderWidth: 2,
    });

    // School Header Band
    page.drawRectangle({
      x: 30,
      y: height - 122,
      width: width - 60,
      height: 92,
      color: rowBg,
    });

    const centerText = (
      text: string,
      yPos: number,
      font: typeof fontBold,
      size: number,
      color: RGB
    ) => {
      const w = font.widthOfTextAtSize(text, size);
      page.drawText(text, {
        x: Math.max(42, (width - w) / 2),
        y: yPos,
        size,
        font,
        color,
      });
    };

    centerText(card.schoolName.toUpperCase(), height - 62, fontBold, 17, accent);
    centerText(
      [card.schoolAddress, `${card.schoolCity}, ${card.schoolProvince}`, card.schoolPhone]
        .filter(Boolean)
        .join(" • "),
      height - 80,
      fontRegular,
      9,
      muted
    );

    // Term Banner
    page.drawRectangle({
      x: 110,
      y: height - 150,
      width: width - 220,
      height: 24,
      color: accent,
    });
    centerText(
      `ACADEMIC RESULT CARD — ${card.termName.toUpperCase()}`,
      height - 142,
      fontBold,
      10,
      rgb(1, 1, 1)
    );

    // Student Particulars Box
    let y = height - 182;
    const leftMeta: Array<[string, string]> = [
      ["Student Name", card.studentName],
      ["Father Name", card.fatherName],
      ["Admission No.", card.admissionNo],
      [
        "Class & Section",
        `${card.className}${card.sectionName ? ` - ${card.sectionName}` : ""}`,
      ],
    ];
    const rightMeta: Array<[string, string]> = [
      ["Academic Year", card.academicYearName],
      [
        "Class Position",
        card.classPosition
          ? `#${card.classPosition} of ${card.totalClassStudents}`
          : "—",
      ],
      [
        "Attendance",
        card.attendancePercentage !== null
          ? `${card.attendancePercentage.toFixed(1)}%`
          : "—",
      ],
      ["Final Grade", `${card.grade} (${card.percentage.toFixed(1)}%)`],
    ];

    for (let i = 0; i < leftMeta.length; i++) {
      const [ll, lv] = leftMeta[i]!;
      const [rl, rv] = rightMeta[i]!;
      page.drawText(`${ll}:`, { x: 46, y, size: 9, font: fontBold, color: muted });
      page.drawText(lv, { x: 140, y, size: 9.5, font: fontRegular, color: ink });
      page.drawText(`${rl}:`, { x: 330, y, size: 9, font: fontBold, color: muted });
      page.drawText(rv, { x: 430, y, size: 9.5, font: fontBold, color: ink });
      y -= 18;
    }

    // Marks Table Header
    y -= 10;
    page.drawRectangle({
      x: 46,
      y: y - 4,
      width: width - 92,
      height: 22,
      color: rowBg,
      borderColor: border,
      borderWidth: 1,
    });
    page.drawText("Subject", { x: 56, y: y + 3, size: 9, font: fontBold, color: ink });
    page.drawText("Max Marks", { x: 255, y: y + 3, size: 9, font: fontBold, color: ink });
    page.drawText("Obtained", { x: 325, y: y + 3, size: 9, font: fontBold, color: ink });
    page.drawText("%", { x: 395, y: y + 3, size: 9, font: fontBold, color: ink });
    page.drawText("Status / Remarks", { x: 445, y: y + 3, size: 9, font: fontBold, color: ink });
    y -= 24;

    for (const sub of card.subjects.slice(0, 14)) {
      const pct =
        sub.isAbsent || sub.obtainedMarks === null || sub.maxMarks <= 0
          ? 0
          : (sub.obtainedMarks / sub.maxMarks) * 100;
      page.drawLine({
        start: { x: 46, y: y - 5 },
        end: { x: width - 46, y: y - 5 },
        thickness: 0.6,
        color: border,
      });
      page.drawText(sub.subjectName, { x: 56, y, size: 9, font: fontRegular, color: ink });
      page.drawText(String(sub.maxMarks), {
        x: 268,
        y,
        size: 9,
        font: fontRegular,
        color: ink,
      });
      page.drawText(
        sub.isAbsent
          ? "Absent"
          : sub.obtainedMarks !== null
            ? String(sub.obtainedMarks)
            : "—",
        {
          x: 335,
          y,
          size: 9,
          font: fontBold,
          color: sub.isAbsent ? rgb(0.8, 0.15, 0.15) : ink,
        }
      );
      page.drawText(sub.isAbsent ? "0.0%" : `${pct.toFixed(1)}%`, {
        x: 392,
        y,
        size: 9,
        font: fontRegular,
        color: muted,
      });
      page.drawText(sub.remarks || (sub.isAbsent ? "Absent" : "Passed"), {
        x: 445,
        y,
        size: 8.5,
        font: fontRegular,
        color: muted,
      });
      y -= 21;
    }

    // Aggregate Summary Box
    y -= 10;
    page.drawRectangle({
      x: 46,
      y: y - 34,
      width: width - 92,
      height: 36,
      color: rowBg,
      borderColor: accent,
      borderWidth: 1,
    });
    page.drawText(
      `Grand Total: ${card.obtainedMarks} / ${card.totalMarks}   |   Percentage: ${card.percentage.toFixed(2)}%   |   Grade: ${card.grade}   |   Rank: ${card.classPosition ? `#${card.classPosition}` : "—"}`,
      {
        x: 60,
        y: y - 20,
        size: 9.5,
        font: fontBold,
        color: accent,
      }
    );

    // Teacher Narrative Remarks
    y -= 62;
    page.drawText("Class Teacher Narrative Remarks:", {
      x: 46,
      y,
      size: 9,
      font: fontBold,
      color: muted,
    });
    const narrative =
      card.teacherNarrativeRemarks ||
      `Consistent effort observed during ${card.termName}. Keep progressing steadily.`;
    let ny = y - 16;
    for (const line of wrapLines(narrative, 82)) {
      page.drawText(line, { x: 46, y: ny, size: 9.5, font: fontRegular, color: ink });
      ny -= 14;
    }

    // Signature Lines
    page.drawLine({
      start: { x: 56, y: 72 },
      end: { x: 196, y: 72 },
      thickness: 0.8,
      color: muted,
    });
    page.drawText("Class Teacher", { x: 96, y: 58, size: 8.5, font: fontBold, color: ink });

    page.drawLine({
      start: { x: width - 200, y: 72 },
      end: { x: width - 56, y: 72 },
      thickness: 0.8,
      color: muted,
    });
    page.drawText("Principal / Controller of Exams", {
      x: width - 196,
      y: 58,
      size: 8.5,
      font: fontBold,
      color: ink,
    });
  }

  return pdfDoc.save();
}

