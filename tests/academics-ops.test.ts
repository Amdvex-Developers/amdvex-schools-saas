import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { generateResultCardsPdfBytes } from "@/lib/academics-ops/result-card-pdf";
import {
  computeStudentTermResults,
  DateSheetEntrySchema,
  DEFAULT_PAKISTANI_GRADING_RULES,
  MarkAttendanceBatchSchema,
  renderAbsentNotificationMessage,
  resolveGradeFromRules,
  SaveClassSubjectMarksSchema,
  TimetableSlotSchema,
} from "@/lib/academics-ops/schemas";

const CLASS_ID = "11111111-1111-4111-8111-111111111111";
const SEC_ID = "22222222-2222-4222-8222-222222222222";
const SUB_1 = "33333333-3333-4333-8333-333333333333";
const SUB_2 = "44444444-4444-4444-8444-444444444444";
const ST_1 = "55555555-5555-4555-8555-555555555555";
const ST_2 = "66666666-6666-4666-8666-666666666666";
const ST_3 = "77777777-7777-4777-8777-777777777777";
const YEAR_ID = "88888888-8888-4888-8888-888888888888";
const TERM_ID = "99999999-9999-4999-8999-999999999999";

describe("Modules 4 & 5: Attendance, Timetable, Grading & Result Cards", () => {
  it("resolves Pakistani BISE letter grades cleanly across thresholds", () => {
    expect(resolveGradeFromRules(94, DEFAULT_PAKISTANI_GRADING_RULES).grade).toBe("A+");
    expect(resolveGradeFromRules(85, DEFAULT_PAKISTANI_GRADING_RULES).grade).toBe("A");
    expect(resolveGradeFromRules(72, DEFAULT_PAKISTANI_GRADING_RULES).grade).toBe("B");
    expect(resolveGradeFromRules(61, DEFAULT_PAKISTANI_GRADING_RULES).grade).toBe("C");
    expect(resolveGradeFromRules(50, DEFAULT_PAKISTANI_GRADING_RULES).grade).toBe("D");
    expect(resolveGradeFromRules(33, DEFAULT_PAKISTANI_GRADING_RULES).grade).toBe("E");
    expect(resolveGradeFromRules(28, DEFAULT_PAKISTANI_GRADING_RULES).grade).toBe("F");
  });

  it("computes class positions with tied ranks, absent subjects, and attendance %", () => {
    const results = computeStudentTermResults({
      students: [
        { id: ST_1, section_id: SEC_ID },
        { id: ST_2, section_id: SEC_ID },
        { id: ST_3, section_id: SEC_ID },
      ],
      marks: [
        // Student 1 & Student 2 tie at 180 / 200 (90% -> Rank #1 each)
        { student_id: ST_1, subject_id: SUB_1, max_marks: 100, obtained_marks: 92, is_absent: false },
        { student_id: ST_1, subject_id: SUB_2, max_marks: 100, obtained_marks: 88, is_absent: false },
        { student_id: ST_2, subject_id: SUB_1, max_marks: 100, obtained_marks: 90, is_absent: false },
        { student_id: ST_2, subject_id: SUB_2, max_marks: 100, obtained_marks: 90, is_absent: false },
        // Student 3 is absent in Subject 2 -> 60 / 200 (30% -> F, Rank #3)
        { student_id: ST_3, subject_id: SUB_1, max_marks: 100, obtained_marks: 60, is_absent: false },
        { student_id: ST_3, subject_id: SUB_2, max_marks: 100, obtained_marks: null, is_absent: true },
      ],
      attendanceRecords: [
        { student_id: ST_1, status: "present" },
        { student_id: ST_1, status: "late" },
        { student_id: ST_1, status: "absent" },
        { student_id: ST_2, status: "present" },
      ],
      gradingRules: DEFAULT_PAKISTANI_GRADING_RULES,
    });

    const r1 = results.find((r) => r.studentId === ST_1)!;
    const r2 = results.find((r) => r.studentId === ST_2)!;
    const r3 = results.find((r) => r.studentId === ST_3)!;

    expect(r1.percentage).toBe(90);
    expect(r1.grade).toBe("A+");
    expect(r1.classPosition).toBe(1);
    expect(r1.attendancePercentage).toBe(66.67);

    expect(r2.classPosition).toBe(1);
    expect(r2.attendancePercentage).toBe(100);

    expect(r3.obtainedMarks).toBe(60);
    expect(r3.grade).toBe("F");
    expect(r3.classPosition).toBe(3);
    expect(r3.attendancePercentage).toBeNull();
  });

  it("validates timetable times, date sheet passing marks, attendance batch & absent alert text", () => {
    expect(
      TimetableSlotSchema.safeParse({
        academicYearId: YEAR_ID,
        classId: CLASS_ID,
        sectionId: SEC_ID,
        shift: "morning",
        dayOfWeek: 1,
        periodNumber: 1,
        startTime: "09:00",
        endTime: "08:30",
        subjectId: SUB_1,
      }).success
    ).toBe(false);

    expect(
      TimetableSlotSchema.safeParse({
        academicYearId: YEAR_ID,
        classId: CLASS_ID,
        sectionId: SEC_ID,
        shift: "evening",
        dayOfWeek: 5,
        periodNumber: 2,
        startTime: "14:00",
        endTime: "14:45",
        subjectId: SUB_1,
      }).success
    ).toBe(true);

    expect(
      DateSheetEntrySchema.safeParse({
        examTermId: TERM_ID,
        classId: CLASS_ID,
        subjectId: SUB_1,
        examDate: "2026-12-01",
        shift: "morning",
        startTime: "09:00",
        endTime: "12:00",
        totalMarks: 50,
        passingMarks: 60,
      }).success
    ).toBe(false);

    expect(
      MarkAttendanceBatchSchema.safeParse({
        classId: CLASS_ID,
        sectionId: SEC_ID,
        shift: "morning",
        attendanceDate: "2026-11-25",
        entries: [{ studentId: ST_1, status: "absent" }],
      }).success
    ).toBe(true);

    expect(
      SaveClassSubjectMarksSchema.safeParse({
        examTermId: TERM_ID,
        classId: CLASS_ID,
        subjectId: SUB_1,
        maxMarks: 100,
        entries: [{ studentId: ST_1, obtainedMarks: 88, isAbsent: false }],
      }).success
    ).toBe(true);

    const sms = renderAbsentNotificationMessage({
      studentName: "Hamza Tariq",
      fatherName: "Tariq Mehmood",
      className: "Grade 1 - Rose",
      date: "2026-11-25",
      shift: "morning",
      schoolName: "Al-Noor Academy",
    });
    expect(sms).toContain("Hamza Tariq");
    expect(sms).toContain("ABSENT");
    expect(sms).toContain("Al-Noor Academy");
  });

  it("generates single and bulk multi-page A4 Result Cards PDF bytes via pdf-lib", async () => {
    const cardBase = {
      schoolName: "Al-Noor Grammar School",
      schoolCity: "Lahore",
      schoolProvince: "Punjab",
      schoolAddress: "14-B Model Town",
      schoolPhone: "+923001234567",
      schoolPrimaryColor: "#0f766e",
      termName: "Mid-Term 2026",
      academicYearName: "2026-2027",
      className: "Grade 1",
      sectionName: "Rose",
      totalMarks: 200,
      obtainedMarks: 180,
      percentage: 90,
      grade: "A+",
      classPosition: 1,
      totalClassStudents: 2,
      attendancePercentage: 95,
      teacherNarrativeRemarks: "Outstanding performance.",
      subjects: [
        { subjectName: "Mathematics", maxMarks: 100, obtainedMarks: 92, isAbsent: false, remarks: "Excellent" },
        { subjectName: "English", maxMarks: 100, obtainedMarks: 88, isAbsent: false, remarks: null },
      ],
    };

    const singlePdf = await generateResultCardsPdfBytes([
      { ...cardBase, studentName: "Hamza Tariq", admissionNo: "ADM-2026-0001", fatherName: "Tariq Mehmood" },
    ]);
    const bulkPdf = await generateResultCardsPdfBytes([
      { ...cardBase, studentName: "Hamza Tariq", admissionNo: "ADM-2026-0001", fatherName: "Tariq Mehmood" },
      { ...cardBase, studentName: "Ayesha Tariq", admissionNo: "ADM-2026-0002", fatherName: "Tariq Mehmood", classPosition: 2 },
    ]);

    expect(Buffer.from(singlePdf.slice(0, 5)).toString("ascii")).toBe("%PDF-");
    expect(Buffer.from(bulkPdf.slice(0, 5)).toString("ascii")).toBe("%PDF-");
    expect(bulkPdf.length).toBeGreaterThan(singlePdf.length);
  });
});

