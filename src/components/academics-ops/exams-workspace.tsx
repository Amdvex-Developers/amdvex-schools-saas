"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import { TenantLink } from "@/components/tenant/tenant-link";
import {
  ArrowLeft,
  Award,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { ResultCardPreviewDialog } from "@/components/academics-ops/result-card-preview-dialog";
import { SchoolActionFeedback } from "@/components/school-admin/action-feedback";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  deleteDateSheetEntryAction,
  saveClassSubjectMarksAction,
  seedDefaultGradingScaleAction,
  toggleExamPublishAction,
  updateStudentNarrativeAction,
  upsertDateSheetEntryAction,
  upsertExamTermAction,
  type AcademicsOpsActionState,
} from "@/lib/academics-ops/actions";
import type {
  ExamResultSummaryJoinedRow,
  TeacherWorkspaceData,
} from "@/lib/academics-ops/queries";
import {
  EXAM_TERM_TYPE_LABELS,
  normalizeHhMm,
} from "@/lib/academics-ops/schemas";
import { SHIFT_LABELS } from "@/lib/pk-format";
import { usePreservedAction } from "@/lib/use-preserved-action";
import type { AppRole, ShiftType, Tenant } from "@/types/database";

const INITIAL_STATE: AcademicsOpsActionState = {};

function CreateTermFormBody({
  slug,
  data,
  onCancel,
  onSucceeded,
}: {
  slug: string;
  data: TeacherWorkspaceData;
  onCancel: () => void;
  onSucceeded: () => void;
}) {
  const defaultYearId =
    data.years.find((y) => y.is_current)?.id ?? data.years[0]?.id ?? "";

  const boundAction = upsertExamTermAction.bind(null, slug);
  const { formRef, state, pending, handleSubmit } = usePreservedAction(
    boundAction,
    INITIAL_STATE
  );

  useEffect(() => {
    if (state.success) {
      formRef.current?.reset();
      const timer = setTimeout(onSucceeded, 650);
      return () => clearTimeout(timer);
    }
  }, [state.success, formRef, onSucceeded]);

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="space-y-4">
      <SchoolActionFeedback state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="term-name">Exam Term Title</Label>
          <Input
            id="term-name"
            name="name"
            placeholder="e.g. Mid-Term Examination November 2026"
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="term-year">Academic Year</Label>
          <Select
            id="term-year"
            name="academicYearId"
            defaultValue={defaultYearId}
            required
          >
            {data.years.map((yr) => (
              <option key={yr.id} value={yr.id}>
                {yr.name}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="term-type">Term Category</Label>
          <Select id="term-type" name="termType" defaultValue="mid_term">
            <option value="monthly">Monthly Test</option>
            <option value="mid_term">Mid-Term Examination</option>
            <option value="final">Final / Annual Examination</option>
            <option value="custom">Assessment / Quiz</option>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="term-weight">Weightage (%)</Label>
          <Input
            id="term-weight"
            name="weightagePercent"
            type="number"
            min={1}
            max={100}
            defaultValue={50}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="term-scale">Grading Scale</Label>
          <Select
            id="term-scale"
            name="gradingScaleId"
            defaultValue={data.gradingScales[0]?.id ?? ""}
          >
            <option value="">Default BISE Scale (A+ to F)</option>
            {data.gradingScales.map((sc) => (
              <option key={sc.id} value={sc.id}>
                {sc.name}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="term-start">Start Date</Label>
          <Input id="term-start" name="startDate" type="date" />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="term-end">End Date</Label>
          <Input id="term-end" name="endDate" type="date" />
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending || data.years.length === 0}>
          {pending ? "Creating..." : "Save Exam Term"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function DateSheetFormBody({
  slug,
  shiftsEnabled,
  data,
  defaultTermId,
  defaultClassId,
  onCancel,
  onSucceeded,
}: {
  slug: string;
  shiftsEnabled: ShiftType[];
  data: TeacherWorkspaceData;
  defaultTermId: string;
  defaultClassId: string;
  onCancel: () => void;
  onSucceeded: () => void;
}) {
  const availableShifts: ShiftType[] =
    shiftsEnabled.length > 0 ? shiftsEnabled : ["morning"];

  const boundAction = upsertDateSheetEntryAction.bind(null, slug);
  const { formRef, state, pending, handleSubmit } = usePreservedAction(
    boundAction,
    INITIAL_STATE
  );

  useEffect(() => {
    if (state.success) {
      const timer = setTimeout(onSucceeded, 650);
      return () => clearTimeout(timer);
    }
  }, [state.success, onSucceeded]);

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="space-y-4">
      <SchoolActionFeedback state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="ds-term">Exam Term</Label>
          <Select
            id="ds-term"
            name="examTermId"
            defaultValue={defaultTermId}
            required
          >
            {data.examTerms.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ds-class">Class</Label>
          <Select
            id="ds-class"
            name="classId"
            defaultValue={defaultClassId}
            required
          >
            {data.classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ds-subject">Subject</Label>
          <Select
            id="ds-subject"
            name="subjectId"
            defaultValue={data.subjects[0]?.id ?? ""}
            required
          >
            {data.subjects.map((sub) => (
              <option key={sub.id} value={sub.id}>
                {sub.name}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ds-date">Exam Date</Label>
          <Input
            id="ds-date"
            name="examDate"
            type="date"
            defaultValue={new Date().toISOString().slice(0, 10)}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ds-shift">Shift</Label>
          <Select id="ds-shift" name="shift" defaultValue={availableShifts[0]}>
            {availableShifts.map((sh) => (
              <option key={sh} value={sh}>
                {SHIFT_LABELS[sh]}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ds-start">Start Time</Label>
          <Input
            id="ds-start"
            name="startTime"
            type="time"
            defaultValue="09:00"
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ds-end">End Time</Label>
          <Input
            id="ds-end"
            name="endTime"
            type="time"
            defaultValue="12:00"
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ds-total">Total Marks</Label>
          <Input
            id="ds-total"
            name="totalMarks"
            type="number"
            min={1}
            defaultValue={100}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ds-passing">Passing Marks</Label>
          <Input
            id="ds-passing"
            name="passingMarks"
            type="number"
            min={0}
            defaultValue={33}
            required
          />
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="ds-room">Exam Hall / Room (Optional)</Label>
          <Input id="ds-room" name="roomLabel" placeholder="Main Hall A" />
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : "Save Date Sheet Paper"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function NarrativeRemarksFormBody({
  slug,
  summary,
  onCancel,
  onSucceeded,
}: {
  slug: string;
  summary: ExamResultSummaryJoinedRow;
  onCancel: () => void;
  onSucceeded: () => void;
}) {
  const boundAction = updateStudentNarrativeAction.bind(null, slug);
  const { formRef, state, pending, handleSubmit } = usePreservedAction(
    boundAction,
    INITIAL_STATE
  );

  useEffect(() => {
    if (state.success) {
      const timer = setTimeout(onSucceeded, 650);
      return () => clearTimeout(timer);
    }
  }, [state.success, onSucceeded]);

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="space-y-4">
      <SchoolActionFeedback state={state} />
      <input type="hidden" name="examTermId" value={summary.exam_term_id} />
      <input type="hidden" name="studentId" value={summary.student_id} />
      <input type="hidden" name="classId" value={summary.class_id} />

      <div className="space-y-1.5">
        <Label htmlFor="nar-remarks">
          Teacher Narrative Remarks ({summary.studentName})
        </Label>
        <Textarea
          id="nar-remarks"
          name="teacherNarrativeRemarks"
          rows={3}
          defaultValue={summary.teacher_narrative_remarks ?? ""}
          placeholder="Excellent class participation and strong improvement in Science..."
        />
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : "Save Remarks"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function ExamsWorkspace({
  slug,
  role,
  tenant,
  shiftsEnabled,
  data,
}: {
  slug: string;
  role: AppRole;
  tenant: Tenant;
  shiftsEnabled: ShiftType[];
  data: TeacherWorkspaceData;
}) {
  const [selectedTermId, setSelectedTermId] = useState(
    data.examTerms[0]?.id ?? ""
  );
  const [selectedClassId, setSelectedClassId] = useState(
    data.classes[0]?.id ?? ""
  );
  const [selectedSubjectId, setSelectedSubjectId] = useState(
    data.subjects[0]?.id ?? ""
  );

  const findDefaultMaxMarks = (termId: string, clsId: string, subId: string) => {
    const ds = data.dateSheetEntries.find(
      (d) =>
        d.exam_term_id === termId &&
        d.class_id === clsId &&
        d.subject_id === subId
    );
    return ds ? String(ds.total_marks) : "100";
  };

  const [maxMarksInput, setMaxMarksInput] = useState(() =>
    findDefaultMaxMarks(
      data.examTerms[0]?.id ?? "",
      data.classes[0]?.id ?? "",
      data.subjects[0]?.id ?? ""
    )
  );
  const [draftMarks, setDraftMarks] = useState<
    Record<string, { obtained: string; isAbsent: boolean; remarks: string }>
  >({});

  const [termOpen, setTermOpen] = useState(false);
  const [termSession, setTermSession] = useState(0);
  const [dsOpen, setDsOpen] = useState(false);
  const [dsSession, setDsSession] = useState(0);
  const [editingNarrative, setEditingNarrative] =
    useState<ExamResultSummaryJoinedRow | null>(null);
  const [narrativeSession, setNarrativeSession] = useState(0);
  const [previewSummary, setPreviewSummary] =
    useState<ExamResultSummaryJoinedRow | null>(null);
  const [adminActionState, setAdminActionState] =
    useState<AcademicsOpsActionState>({});

  useLayoutEffect(() => {
    return () => {
      setTermOpen(false);
      setDsOpen(false);
      setEditingNarrative(null);
      setPreviewSummary(null);
    };
  }, []);

  const closeTerm = useCallback(() => setTermOpen(false), []);
  const closeDs = useCallback(() => setDsOpen(false), []);
  const closeNarrative = useCallback(() => setEditingNarrative(null), []);

  const boundSaveMarks = saveClassSubjectMarksAction.bind(null, slug);
  const {
    formRef: marksFormRef,
    state: marksState,
    pending: marksPending,
    handleSubmit: handleMarksSubmit,
  } = usePreservedAction(boundSaveMarks, INITIAL_STATE);

  const classStudents = useMemo(
    () => data.students.filter((s) => s.class_id === selectedClassId),
    [data.students, selectedClassId]
  );

  const existingMarksMap = useMemo(() => {
    const map = new Map<
      string,
      { obtained: string; isAbsent: boolean; remarks: string }
    >();
    for (const m of data.examMarks) {
      if (
        m.exam_term_id === selectedTermId &&
        m.class_id === selectedClassId &&
        m.subject_id === selectedSubjectId
      ) {
        map.set(m.student_id, {
          obtained: m.obtained_marks !== null ? String(m.obtained_marks) : "",
          isAbsent: m.is_absent,
          remarks: m.remarks ?? "",
        });
      }
    }
    return map;
  }, [data.examMarks, selectedTermId, selectedClassId, selectedSubjectId]);

  const resolvedMarksGrid = useMemo(
    () =>
      classStudents.map((st) => {
        const draft = draftMarks[st.id];
        const existing = existingMarksMap.get(st.id);
        return {
          student: st,
          obtained: draft?.obtained ?? existing?.obtained ?? "",
          isAbsent: draft?.isAbsent ?? existing?.isAbsent ?? false,
          remarks: draft?.remarks ?? existing?.remarks ?? "",
        };
      }),
    [classStudents, draftMarks, existingMarksMap]
  );

  const entriesPayload = useMemo(
    () =>
      resolvedMarksGrid.map((row) => ({
        studentId: row.student.id,
        obtainedMarks:
          row.isAbsent || row.obtained.trim() === ""
            ? null
            : Number(row.obtained),
        isAbsent: row.isAbsent,
        remarks: row.remarks,
      })),
    [resolvedMarksGrid]
  );

  const filteredSummaries = useMemo(
    () =>
      data.resultSummaries.filter(
        (s) =>
          s.exam_term_id === selectedTermId && s.class_id === selectedClassId
      ),
    [data.resultSummaries, selectedTermId, selectedClassId]
  );

  const filteredDateSheet = useMemo(
    () =>
      data.dateSheetEntries.filter(
        (d) =>
          (!selectedTermId || d.exam_term_id === selectedTermId) &&
          (!selectedClassId || d.class_id === selectedClassId)
      ),
    [data.dateSheetEntries, selectedTermId, selectedClassId]
  );

  const updateDraftCell = (
    studentId: string,
    patch: Partial<{ obtained: string; isAbsent: boolean; remarks: string }>
  ) => {
    setDraftMarks((prev) => {
      const existing = existingMarksMap.get(studentId);
      const curr = prev[studentId] ?? {
        obtained: existing?.obtained ?? "",
        isAbsent: existing?.isAbsent ?? false,
        remarks: existing?.remarks ?? "",
      };
      return {
        ...prev,
        [studentId]: { ...curr, ...patch },
      };
    });
  };

  async function handleSeedScale() {
    const res = await seedDefaultGradingScaleAction(slug);
    setAdminActionState(res);
  }

  async function handleTogglePublish(termId: string, nextPublished: boolean) {
    const res = await toggleExamPublishAction(slug, termId, nextPublished);
    setAdminActionState(res);
  }

  async function handleDeleteDateSheet(entryId: string) {
    const res = await deleteDateSheetEntryAction(slug, entryId);
    setAdminActionState(res);
  }

  const effectiveTermId = selectedTermId || data.examTerms[0]?.id || "";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button asChild variant="outline" size="sm">
          <TenantLink href="/teacher">
            <ArrowLeft className="h-4 w-4" />
            Attendance Hub
          </TenantLink>
        </Button>

        {role === "school_admin" ? (
          <div className="flex flex-wrap gap-2">
            {data.gradingScales.length === 0 ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleSeedScale}
              >
                <Sparkles className="h-4 w-4" />
                Seed BISE Grading Scale
              </Button>
            ) : null}

            <Dialog
              open={termOpen}
              onOpenChange={(next) => {
                setTermOpen(next);
                if (next) setTermSession((s) => s + 1);
              }}
            >
              <DialogTrigger asChild>
                <Button size="sm">
                  <Plus className="h-4 w-4" />
                  New Exam Term
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Create Exam Term</DialogTitle>
                  <DialogDescription>
                    Define monthly, mid-term, or final exam sessions for grade &
                    rank computation.
                  </DialogDescription>
                </DialogHeader>
                <CreateTermFormBody
                  key={termSession}
                  slug={slug}
                  data={data}
                  onCancel={closeTerm}
                  onSucceeded={closeTerm}
                />
              </DialogContent>
            </Dialog>
          </div>
        ) : null}
      </div>

      <SchoolActionFeedback state={adminActionState} />

      <Tabs defaultValue="marks">
        <TabsList>
          <TabsTrigger value="marks">
            Marks Entry Grid & Result Cards ({filteredSummaries.length})
          </TabsTrigger>
          <TabsTrigger value="setup">
            Exam Terms & Date Sheet ({data.examTerms.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="marks" className="space-y-6">
          {/* Marks Entry Card */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <FileSpreadsheet className="h-4 w-4 text-primary" />
                Class Subject Marks Entry Grid
              </CardTitle>
              <CardDescription className="text-xs">
                Saving subject marks automatically recalculates aggregate
                totals, percentage, Pakistani BISE letter grade, and class
                position ranks.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {data.examTerms.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                  {role === "school_admin"
                    ? "Create an Exam Term first using the New Exam Term button above."
                    : "Ask your School Principal to create an Exam Term in Exam Setup."}
                </div>
              ) : (
                <form
                  ref={marksFormRef}
                  onSubmit={handleMarksSubmit}
                  className="space-y-4"
                >
                  <SchoolActionFeedback state={marksState} />
                  <input
                    type="hidden"
                    name="entriesJson"
                    value={JSON.stringify(entriesPayload)}
                  />

                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="mk-term">Exam Term</Label>
                      <Select
                        id="mk-term"
                        name="examTermId"
                        value={effectiveTermId}
                        onChange={(e) => {
                          const next = e.target.value;
                          setSelectedTermId(next);
                          setMaxMarksInput(
                            findDefaultMaxMarks(
                              next,
                              selectedClassId,
                              selectedSubjectId
                            )
                          );
                          setDraftMarks({});
                        }}
                      >
                        {data.examTerms.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="mk-class">Class</Label>
                      <Select
                        id="mk-class"
                        name="classId"
                        value={selectedClassId}
                        onChange={(e) => {
                          const next = e.target.value;
                          setSelectedClassId(next);
                          setMaxMarksInput(
                            findDefaultMaxMarks(
                              effectiveTermId,
                              next,
                              selectedSubjectId
                            )
                          );
                          setDraftMarks({});
                        }}
                      >
                        {data.classes.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="mk-subject">Subject</Label>
                      <Select
                        id="mk-subject"
                        name="subjectId"
                        value={selectedSubjectId}
                        onChange={(e) => {
                          const next = e.target.value;
                          setSelectedSubjectId(next);
                          setMaxMarksInput(
                            findDefaultMaxMarks(
                              effectiveTermId,
                              selectedClassId,
                              next
                            )
                          );
                          setDraftMarks({});
                        }}
                      >
                        {data.subjects.map((sub) => (
                          <option key={sub.id} value={sub.id}>
                            {sub.name}
                          </option>
                        ))}
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="mk-max">Total / Max Marks</Label>
                      <Input
                        id="mk-max"
                        name="maxMarks"
                        type="number"
                        min={1}
                        step="0.5"
                        value={maxMarksInput}
                        onChange={(e) => setMaxMarksInput(e.target.value)}
                        required
                      />
                    </div>
                  </div>

                  {classStudents.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                      No active students enrolled in this class yet.
                    </div>
                  ) : (
                    <>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Admission #</TableHead>
                            <TableHead>Student</TableHead>
                            <TableHead className="w-36">
                              Obtained (/{maxMarksInput || 100})
                            </TableHead>
                            <TableHead className="w-24">Absent</TableHead>
                            <TableHead>Subject Remarks</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {resolvedMarksGrid.map((row) => (
                            <TableRow key={row.student.id}>
                              <TableCell className="font-mono text-xs">
                                {row.student.admission_no}
                              </TableCell>
                              <TableCell className="text-xs font-medium">
                                {row.student.full_name}
                              </TableCell>
                              <TableCell>
                                <Input
                                  type="number"
                                  min={0}
                                  max={Number(maxMarksInput) || 1000}
                                  step="0.5"
                                  disabled={row.isAbsent}
                                  value={row.isAbsent ? "" : row.obtained}
                                  aria-label={`Marks for ${row.student.full_name}`}
                                  onChange={(e) =>
                                    updateDraftCell(row.student.id, {
                                      obtained: e.target.value,
                                    })
                                  }
                                  className="h-8 font-mono text-xs"
                                />
                              </TableCell>
                              <TableCell>
                                <label className="flex cursor-pointer items-center gap-1.5 text-xs">
                                  <input
                                    type="checkbox"
                                    checked={row.isAbsent}
                                    onChange={(e) =>
                                      updateDraftCell(row.student.id, {
                                        isAbsent: e.target.checked,
                                      })
                                    }
                                    className="h-4 w-4 accent-primary"
                                  />
                                  Abs
                                </label>
                              </TableCell>
                              <TableCell>
                                <Input
                                  value={row.remarks}
                                  onChange={(e) =>
                                    updateDraftCell(row.student.id, {
                                      remarks: e.target.value,
                                    })
                                  }
                                  placeholder="Optional"
                                  className="h-8 text-xs"
                                />
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>

                      <div className="flex justify-end">
                        <Button
                          type="submit"
                          disabled={marksPending || !selectedSubjectId}
                        >
                          {marksPending
                            ? "Saving & Computing..."
                            : "Save Marks & Compute Positions"}
                        </Button>
                      </div>
                    </>
                  )}
                </form>
              )}
            </CardContent>
          </Card>

          {/* Computed Result Cards & Bulk Export */}
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Award className="h-4 w-4 text-primary" />
                  Class Merit List & Result Cards ({filteredSummaries.length})
                </CardTitle>
                <CardDescription className="text-xs">
                  Computed automatically whenever subject marks are saved.
                </CardDescription>
              </div>

              {filteredSummaries.length > 0 && effectiveTermId && selectedClassId ? (
                <Button asChild size="sm" variant="outline">
                  <a
                    href={`/api/results/term/${effectiveTermId}/bulk-pdf?classId=${selectedClassId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Download className="h-4 w-4" />
                    Download Bulk Class Result Cards (PDF)
                  </a>
                </Button>
              ) : null}
            </CardHeader>
            <CardContent>
              {filteredSummaries.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Save at least one subject&apos;s marks above to compute class
                  grades and result cards.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Position</TableHead>
                      <TableHead>Student</TableHead>
                      <TableHead>Marks</TableHead>
                      <TableHead>Grade & %</TableHead>
                      <TableHead>Attendance</TableHead>
                      <TableHead className="text-right">Result Card</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredSummaries.map((sum) => (
                      <TableRow key={sum.id}>
                        <TableCell className="font-mono text-xs font-bold text-primary">
                          #{sum.class_position ?? "—"}
                        </TableCell>
                        <TableCell className="text-xs">
                          <div className="font-medium">{sum.studentName}</div>
                          <div className="text-muted-foreground">
                            {sum.admissionNo}
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {sum.obtained_marks} / {sum.total_marks}
                        </TableCell>
                        <TableCell>
                          <Badge variant="success">
                            {sum.grade} ({sum.percentage.toFixed(1)}%)
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs">
                          {sum.attendance_percentage !== null
                            ? `${sum.attendance_percentage.toFixed(1)}%`
                            : "—"}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setEditingNarrative(sum);
                                setNarrativeSession((s) => s + 1);
                              }}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setPreviewSummary(sum)}
                            >
                              <BookOpen className="h-3.5 w-3.5" />
                              Card
                            </Button>
                            <Button asChild size="sm" variant="outline">
                              <a
                                href={`/api/results/${sum.id}/pdf?download=1`}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                <Download className="h-3.5 w-3.5" />
                                PDF
                              </a>
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="setup" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Examination Terms & Parent Publishing
              </CardTitle>
              <CardDescription className="text-xs">
                Result cards become visible to parents automatically once the
                School Principal clicks Publish Results.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {data.examTerms.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No examination terms defined yet.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Term Name</TableHead>
                      <TableHead>Category & Weight</TableHead>
                      <TableHead>Status</TableHead>
                      {role === "school_admin" ? (
                        <TableHead className="text-right">Publish</TableHead>
                      ) : null}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.examTerms.map((term) => (
                      <TableRow key={term.id}>
                        <TableCell className="text-xs font-semibold">
                          {term.name}
                        </TableCell>
                        <TableCell className="text-xs">
                          {EXAM_TERM_TYPE_LABELS[term.term_type]} •{" "}
                          {term.weightage_percent}%
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={term.is_published ? "success" : "warning"}
                          >
                            {term.is_published
                              ? "Published to Parents"
                              : "Draft / Internal"}
                          </Badge>
                        </TableCell>
                        {role === "school_admin" ? (
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-1.5">
                              {!term.is_published ? (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() =>
                                    toggleExamPublishAction(
                                      slug,
                                      term.id,
                                      true,
                                      "none"
                                    ).then(setAdminActionState)
                                  }
                                >
                                  Publish Silently
                                </Button>
                              ) : null}
                              <Button
                                size="sm"
                                variant={term.is_published ? "outline" : "default"}
                                onClick={() =>
                                  handleTogglePublish(term.id, !term.is_published)
                                }
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {term.is_published
                                  ? "Unpublish"
                                  : "Publish Results"}
                              </Button>
                            </div>
                          </TableCell>
                        ) : null}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <CalendarDays className="h-4 w-4 text-primary" />
                  Exam Date Sheet ({filteredDateSheet.length})
                </CardTitle>
                <CardDescription className="text-xs">
                  Exam paper dates, times, shifts, and passing criteria.
                </CardDescription>
              </div>

              {role === "school_admin" && data.examTerms.length > 0 ? (
                <Dialog
                  open={dsOpen}
                  onOpenChange={(next) => {
                    setDsOpen(next);
                    if (next) setDsSession((s) => s + 1);
                  }}
                >
                  <DialogTrigger asChild>
                    <Button size="sm" variant="outline">
                      <Plus className="h-4 w-4" />
                      Add Date Sheet Paper
                    </Button>
                  </DialogTrigger>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>Schedule Exam Date Sheet Paper</DialogTitle>
                      <DialogDescription>
                        Sets date, timing, room, and total/passing marks per
                        class subject.
                      </DialogDescription>
                    </DialogHeader>
                    <DateSheetFormBody
                      key={dsSession}
                      slug={slug}
                      shiftsEnabled={shiftsEnabled}
                      data={data}
                      defaultTermId={effectiveTermId}
                      defaultClassId={selectedClassId}
                      onCancel={closeDs}
                      onSucceeded={closeDs}
                    />
                  </DialogContent>
                </Dialog>
              ) : null}
            </CardHeader>
            <CardContent>
              {filteredDateSheet.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No date sheet papers scheduled for this filter yet.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date & Time</TableHead>
                      <TableHead>Class</TableHead>
                      <TableHead>Subject</TableHead>
                      <TableHead>Marks</TableHead>
                      <TableHead>Shift & Room</TableHead>
                      {role === "school_admin" ? (
                        <TableHead className="text-right">Remove</TableHead>
                      ) : null}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredDateSheet.map((entry) => (
                      <TableRow key={entry.id}>
                        <TableCell className="text-xs">
                          <div className="font-mono font-medium">
                            {entry.exam_date}
                          </div>
                          <div className="font-mono text-muted-foreground">
                            {normalizeHhMm(entry.start_time)} –{" "}
                            {normalizeHhMm(entry.end_time)}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs font-medium">
                          {entry.className}
                        </TableCell>
                        <TableCell className="text-xs font-semibold">
                          {entry.subjectName}
                        </TableCell>
                        <TableCell className="text-xs">
                          Total {entry.total_marks} (Pass{" "}
                          {entry.passing_marks})
                        </TableCell>
                        <TableCell className="text-xs">
                          {SHIFT_LABELS[entry.shift]}
                          {entry.room_label ? ` • ${entry.room_label}` : ""}
                        </TableCell>
                        {role === "school_admin" ? (
                          <TableCell className="text-right">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleDeleteDateSheet(entry.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5 text-destructive" />
                            </Button>
                          </TableCell>
                        ) : null}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog
        open={Boolean(editingNarrative)}
        onOpenChange={(next) => {
          if (!next) setEditingNarrative(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Teacher Narrative Remarks</DialogTitle>
            <DialogDescription>
              Appears directly on the printed and PDF Result Card.
            </DialogDescription>
          </DialogHeader>
          {editingNarrative ? (
            <NarrativeRemarksFormBody
              key={`${editingNarrative.id}-${narrativeSession}`}
              slug={slug}
              summary={editingNarrative}
              onCancel={closeNarrative}
              onSucceeded={closeNarrative}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <ResultCardPreviewDialog
        summary={previewSummary}
        tenant={tenant}
        open={Boolean(previewSummary)}
        onOpenChange={(next) => {
          if (!next) setPreviewSummary(null);
        }}
      />
    </div>
  );
}

