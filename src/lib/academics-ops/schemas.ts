import * as z from "zod";
import type {
  AttendanceRecord,
  AttendanceStatus,
  ExamDateSheetEntry,
  ExamMark,
  ExamTermType,
  GradingRule,
  ShiftType,
} from "@/types/database";

export const DEFAULT_PAKISTANI_GRADING_RULES: GradingRule[] = [
  { minPercent: 90, grade: "A+", remarks: "Outstanding" },
  { minPercent: 80, grade: "A", remarks: "Excellent" },
  { minPercent: 70, grade: "B", remarks: "Very Good" },
  { minPercent: 60, grade: "C", remarks: "Good" },
  { minPercent: 50, grade: "D", remarks: "Satisfactory" },
  { minPercent: 33, grade: "E", remarks: "Pass" },
  { minPercent: 0, grade: "F", remarks: "Needs Improvement" },
];

export const ATTENDANCE_STATUS_LABELS: Record<AttendanceStatus, string> = {
  present: "Present",
  absent: "Absent",
  late: "Late",
  leave: "Leave",
};

export const EXAM_TERM_TYPE_LABELS: Record<ExamTermType, string> = {
  monthly: "Monthly Test",
  mid_term: "Mid-Term Examination",
  final: "Final / Annual Examination",
  custom: "Assessment / Quiz",
};

export const DAY_OF_WEEK_LABELS: Record<number, string> = {
  1: "Monday",
  2: "Tuesday",
  3: "Wednesday",
  4: "Thursday",
  5: "Friday",
  6: "Saturday",
};

const hhmmRegex = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

export function normalizeHhMm(time: string): string {
  const clean = time.trim();
  return clean.length >= 5 ? clean.slice(0, 5) : clean;
}

export const AttendanceEntrySchema = z.object({
  studentId: z.uuid(),
  status: z.enum(["present", "absent", "late", "leave"]),
  leaveReason: z.string().trim().max(200).optional(),
});

export const MarkAttendanceBatchSchema = z.object({
  classId: z.uuid({ error: "Select a class." }),
  sectionId: z.uuid({ error: "Select a section." }),
  shift: z.enum(["morning", "evening"]),
  attendanceDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Select a valid attendance date." }),
  academicYearId: z
    .string()
    .trim()
    .optional()
    .refine((v) => !v || z.uuid().safeParse(v).success, {
      error: "Invalid academic year.",
    }),
  queueAbsentAlerts: z.boolean().default(true),
  alertChannel: z.enum(["whatsapp", "sms"]).default("whatsapp"),
  entries: z
    .array(AttendanceEntrySchema)
    .min(1, { error: "No active students found in this section." }),
});

export const TimetableSlotSchema = z
  .object({
    slotId: z
      .string()
      .trim()
      .optional()
      .refine((v) => !v || z.uuid().safeParse(v).success, {
        error: "Invalid timetable slot.",
      }),
    academicYearId: z.uuid({ error: "Select an academic year." }),
    classId: z.uuid({ error: "Select a class." }),
    sectionId: z.uuid({ error: "Select a section." }),
    shift: z.enum(["morning", "evening"]),
    dayOfWeek: z.coerce.number().int().min(1).max(6),
    periodNumber: z.coerce.number().int().min(1).max(12),
    startTime: z.string().trim().regex(hhmmRegex, { error: "Valid start time HH:MM required." }),
    endTime: z.string().trim().regex(hhmmRegex, { error: "Valid end time HH:MM required." }),
    subjectId: z.uuid({ error: "Select a subject." }),
    teacherUserId: z
      .string()
      .trim()
      .optional()
      .refine((v) => !v || z.uuid().safeParse(v).success, {
        error: "Invalid teacher selection.",
      }),
    roomLabel: z.string().trim().max(40).optional(),
  })
  .refine((d) => normalizeHhMm(d.endTime) > normalizeHhMm(d.startTime), {
    path: ["endTime"],
    error: "End time must be after start time.",
  });

export const ExamTermSchema = z
  .object({
    termId: z
      .string()
      .trim()
      .optional()
      .refine((v) => !v || z.uuid().safeParse(v).success, {
        error: "Invalid exam term.",
      }),
    academicYearId: z.uuid({ error: "Select an academic year." }),
    name: z
      .string()
      .trim()
      .min(2, { error: "Term name must be at least 2 characters." })
      .max(80),
    termType: z.enum(["monthly", "mid_term", "final", "custom"]),
    weightagePercent: z.coerce
      .number()
      .positive({ error: "Weightage must be > 0." })
      .max(100, { error: "Weightage cannot exceed 100%." }),
    gradingScaleId: z
      .string()
      .trim()
      .optional()
      .refine((v) => !v || z.uuid().safeParse(v).success, {
        error: "Invalid grading scale.",
      }),
    startDate: z
      .string()
      .trim()
      .optional()
      .refine((v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), {
        error: "Invalid start date.",
      }),
    endDate: z
      .string()
      .trim()
      .optional()
      .refine((v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), {
        error: "Invalid end date.",
      }),
  })
  .refine(
    (d) => {
      if (d.startDate && d.endDate) return d.endDate >= d.startDate;
      return true;
    },
    {
      path: ["endDate"],
      error: "End date cannot be earlier than start date.",
    }
  );

export const DateSheetEntrySchema = z
  .object({
    examTermId: z.uuid({ error: "Select an exam term." }),
    classId: z.uuid({ error: "Select a class." }),
    subjectId: z.uuid({ error: "Select a subject." }),
    examDate: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Select valid exam date." }),
    shift: z.enum(["morning", "evening"]),
    startTime: z.string().trim().regex(hhmmRegex, { error: "Enter valid start time." }),
    endTime: z.string().trim().regex(hhmmRegex, { error: "Enter valid end time." }),
    totalMarks: z.coerce.number().positive().max(1000).default(100),
    passingMarks: z.coerce.number().min(0).max(1000).default(33),
    roomLabel: z.string().trim().max(40).optional(),
  })
  .refine((d) => d.passingMarks <= d.totalMarks, {
    path: ["passingMarks"],
    error: "Passing marks cannot exceed total marks.",
  })
  .refine((d) => normalizeHhMm(d.endTime) > normalizeHhMm(d.startTime), {
    path: ["endTime"],
    error: "End time must be after start time.",
  });

export const ExamMarkEntrySchema = z.object({
  studentId: z.uuid(),
  obtainedMarks: z
    .union([z.null(), z.coerce.number().min(0).max(1000)])
    .optional(),
  isAbsent: z.boolean().default(false),
  remarks: z.string().trim().max(200).optional(),
});

export const SaveClassSubjectMarksSchema = z.object({
  examTermId: z.uuid({ error: "Select an exam term." }),
  classId: z.uuid({ error: "Select a class." }),
  subjectId: z.uuid({ error: "Select a subject." }),
  maxMarks: z.coerce
    .number()
    .positive({ error: "Max marks must be greater than zero." })
    .max(1000),
  entries: z
    .array(ExamMarkEntrySchema)
    .min(1, { error: "No students to save marks for." }),
});

export const UpdateStudentNarrativeSchema = z.object({
  examTermId: z.uuid(),
  studentId: z.uuid(),
  classId: z.uuid(),
  teacherNarrativeRemarks: z.string().trim().max(400),
});

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function resolveGradeFromRules(
  percentage: number,
  rules: GradingRule[] = DEFAULT_PAKISTANI_GRADING_RULES
): { grade: string; remarks: string } {
  const effective = rules.length > 0 ? rules : DEFAULT_PAKISTANI_GRADING_RULES;
  const sorted = [...effective].sort((a, b) => b.minPercent - a.minPercent);
  for (const rule of sorted) {
    if (percentage >= rule.minPercent) {
      return { grade: rule.grade, remarks: rule.remarks ?? "" };
    }
  }
  const lowest = sorted[sorted.length - 1];
  return { grade: lowest?.grade ?? "F", remarks: lowest?.remarks ?? "" };
}

export interface ComputedStudentResult {
  studentId: string;
  sectionId: string | null;
  totalMarks: number;
  obtainedMarks: number;
  percentage: number;
  grade: string;
  classPosition: number;
  attendancePercentage: number | null;
}

export function computeStudentTermResults(input: {
  students: Array<{ id: string; section_id: string | null }>;
  marks: Array<
    Pick<
      ExamMark,
      "student_id" | "subject_id" | "max_marks" | "obtained_marks" | "is_absent"
    >
  >;
  dateSheetEntries?: Array<Pick<ExamDateSheetEntry, "subject_id" | "total_marks">>;
  attendanceRecords?: Array<Pick<AttendanceRecord, "student_id" | "status">>;
  gradingRules?: GradingRule[];
}): ComputedStudentResult[] {
  const marksByStudent = new Map<
    string,
    Array<Pick<ExamMark, "subject_id" | "max_marks" | "obtained_marks" | "is_absent">>
  >();
  for (const m of input.marks) {
    const arr = marksByStudent.get(m.student_id) ?? [];
    arr.push(m);
    marksByStudent.set(m.student_id, arr);
  }

  const attendanceByStudent = new Map<string, { presentish: number; total: number }>();
  for (const rec of input.attendanceRecords ?? []) {
    const entry = attendanceByStudent.get(rec.student_id) ?? {
      presentish: 0,
      total: 0,
    };
    entry.total += 1;
    if (rec.status === "present" || rec.status === "late") {
      entry.presentish += 1;
    }
    attendanceByStudent.set(rec.student_id, entry);
  }

  const rawRows = input.students.map((st) => {
    const stMarks = marksByStudent.get(st.id) ?? [];
    const totalFromMarks = stMarks.reduce(
      (sum, m) => sum + Math.max(0, Number(m.max_marks)),
      0
    );
    const obtainedFromMarks = stMarks.reduce(
      (sum, m) =>
        sum + (m.is_absent ? 0 : Math.max(0, Number(m.obtained_marks ?? 0))),
      0
    );

    const totalMarks =
      totalFromMarks > 0
        ? round2(totalFromMarks)
        : round2(
            (input.dateSheetEntries ?? []).reduce(
              (sum, d) => sum + Math.max(0, Number(d.total_marks)),
              0
            )
          );
    const obtainedMarks = round2(obtainedFromMarks);
    const percentage =
      totalMarks > 0 ? round2((obtainedMarks / totalMarks) * 100) : 0;

    const { grade } = resolveGradeFromRules(percentage, input.gradingRules);

    const att = attendanceByStudent.get(st.id);
    const attendancePercentage =
      att && att.total > 0 ? round2((att.presentish / att.total) * 100) : null;

    return {
      studentId: st.id,
      sectionId: st.section_id,
      totalMarks,
      obtainedMarks,
      percentage,
      grade,
      attendancePercentage,
    };
  });

  // Sort descending by percentage then obtainedMarks for standard competition rank (1, 1, 3...)
  const sorted = [...rawRows].sort((a, b) => {
    if (b.percentage !== a.percentage) return b.percentage - a.percentage;
    return b.obtainedMarks - a.obtainedMarks;
  });

  const positions = new Map<string, number>();
  let lastPct: number | null = null;
  let lastRank = 0;

  sorted.forEach((row, idx) => {
    if (lastPct !== null && row.percentage === lastPct) {
      positions.set(row.studentId, lastRank);
    } else {
      const rank = idx + 1;
      positions.set(row.studentId, rank);
      lastRank = rank;
      lastPct = row.percentage;
    }
  });

  return sorted.map((row) => ({
    ...row,
    classPosition: positions.get(row.studentId) ?? 1,
  }));
}

export function renderAbsentNotificationMessage(input: {
  studentName: string;
  fatherName: string;
  className: string;
  date: string;
  shift: ShiftType;
  schoolName: string;
}): string {
  const shiftLabel = input.shift === "morning" ? "Morning" : "Evening";
  return `Dear ${input.fatherName}, ${input.studentName} (${input.className}) was marked ABSENT on ${input.date} (${shiftLabel} shift). — ${input.schoolName}`;
}

