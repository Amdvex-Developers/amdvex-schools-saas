"use client";

import { useCallback, useEffect, useLayoutEffect, useState, useTransition } from "react";
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  Layers,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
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
import { formatPKR, SHIFT_LABELS } from "@/lib/pk-format";
import {
  assignClassSubjectAction,
  createAcademicYearAction,
  createSubjectAction,
  deleteSchoolClassAction,
  deleteSchoolSectionAction,
  deleteSubjectAction,
  removeClassSubjectAction,
  type SchoolActionState,
  seedDefaultPakistaniSubjectsAction,
  setCurrentAcademicYearAction,
  upsertSchoolClassAction,
  upsertSchoolSectionAction,
} from "@/lib/school-admin/actions";
import type { SchoolAcademicsPageData } from "@/lib/school-admin/queries";
import { usePreservedAction } from "@/lib/use-preserved-action";
import type {
  SchoolClass,
  SchoolSection,
  ShiftType,
  StaffMemberView,
} from "@/types/database";

const INITIAL_STATE: SchoolActionState = {};

function normalizeTabParam(tab?: string): "classes" | "subjects" | "years" {
  if (tab === "subjects" || tab === "years") return tab;
  return "classes";
}

function ClassFormBody({
  slug,
  existingClass,
  nextLevelOrder,
  onCancel,
  onSucceeded,
}: {
  slug: string;
  existingClass?: SchoolClass;
  nextLevelOrder: number;
  onCancel: () => void;
  onSucceeded: () => void;
}) {
  const boundAction = upsertSchoolClassAction.bind(null, slug);
  const { formRef, state, pending, handleSubmit } = usePreservedAction(
    boundAction,
    INITIAL_STATE
  );

  useEffect(() => {
    if (state.success) {
      if (!existingClass) formRef.current?.reset();
      const timer = setTimeout(onSucceeded, 600);
      return () => clearTimeout(timer);
    }
  }, [state.success, existingClass, formRef, onSucceeded]);

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="space-y-4">
      {existingClass ? (
        <input type="hidden" name="classId" value={existingClass.id} />
      ) : null}
      <SchoolActionFeedback state={state} />

      <div className="space-y-1.5">
        <Label htmlFor={`cls-name-${existingClass?.id ?? "new"}`}>
          Class Name
        </Label>
        <Input
          id={`cls-name-${existingClass?.id ?? "new"}`}
          name="name"
          defaultValue={existingClass?.name ?? ""}
          placeholder="e.g. Class 5, O-Level 1"
          required
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor={`cls-order-${existingClass?.id ?? "new"}`}>
            Promotion Order
          </Label>
          <Input
            id={`cls-order-${existingClass?.id ?? "new"}`}
            name="levelOrder"
            type="number"
            min={1}
            defaultValue={existingClass?.level_order ?? nextLevelOrder}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={`cls-fee-${existingClass?.id ?? "new"}`}>
            Monthly Fee (PKR)
          </Label>
          <Input
            id={`cls-fee-${existingClass?.id ?? "new"}`}
            name="defaultMonthlyFeePkr"
            type="number"
            min={0}
            defaultValue={existingClass?.default_monthly_fee_pkr ?? 3500}
            required
          />
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Close
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : "Save Class"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function ClassFormDialog({
  slug,
  existingClass,
  nextLevelOrder,
}: {
  slug: string;
  existingClass?: SchoolClass;
  nextLevelOrder: number;
}) {
  const [open, setOpen] = useState(false);
  const [sessionKey, setSessionKey] = useState(0);
  const closeDialog = useCallback(() => setOpen(false), []);

  useLayoutEffect(() => {
    return () => setOpen(false);
  }, []);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) setSessionKey((k) => k + 1);
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        {existingClass ? (
          <Button size="sm" variant="outline">
            <Pencil className="h-3.5 w-3.5" />
            Edit
          </Button>
        ) : (
          <Button size="sm">
            <Plus className="h-4 w-4" />
            Add Class
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            {existingClass ? `Edit ${existingClass.name}` : "Add New Class"}
          </DialogTitle>
          <DialogDescription>
            Configure class sequence order and default monthly tuition in PKR.
          </DialogDescription>
        </DialogHeader>
        <ClassFormBody
          key={sessionKey}
          slug={slug}
          existingClass={existingClass}
          nextLevelOrder={nextLevelOrder}
          onCancel={closeDialog}
          onSucceeded={closeDialog}
        />
      </DialogContent>
    </Dialog>
  );
}

function SectionFormBody({
  slug,
  classes,
  teachers,
  shiftsEnabled,
  defaultClassId,
  existingSection,
  onCancel,
  onSucceeded,
}: {
  slug: string;
  classes: SchoolClass[];
  teachers: StaffMemberView[];
  shiftsEnabled: ShiftType[];
  defaultClassId?: string;
  existingSection?: SchoolSection;
  onCancel: () => void;
  onSucceeded: () => void;
}) {
  const boundAction = upsertSchoolSectionAction.bind(null, slug);
  const { formRef, state, pending, handleSubmit } = usePreservedAction(
    boundAction,
    INITIAL_STATE
  );

  useEffect(() => {
    if (state.success) {
      if (!existingSection) formRef.current?.reset();
      const timer = setTimeout(onSucceeded, 600);
      return () => clearTimeout(timer);
    }
  }, [state.success, existingSection, formRef, onSucceeded]);

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="space-y-4">
      {existingSection ? (
        <input type="hidden" name="sectionId" value={existingSection.id} />
      ) : null}
      <SchoolActionFeedback state={state} />

      <div className="space-y-1.5">
        <Label htmlFor={`sec-cls-${existingSection?.id ?? "new"}`}>
          Class
        </Label>
        <Select
          id={`sec-cls-${existingSection?.id ?? "new"}`}
          name="classId"
          defaultValue={
            existingSection?.class_id ?? defaultClassId ?? classes[0]?.id
          }
        >
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor={`sec-name-${existingSection?.id ?? "new"}`}>
            Section Name
          </Label>
          <Input
            id={`sec-name-${existingSection?.id ?? "new"}`}
            name="name"
            defaultValue={existingSection?.name ?? "B"}
            placeholder="A, B, Iqbal"
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={`sec-cap-${existingSection?.id ?? "new"}`}>
            Capacity
          </Label>
          <Input
            id={`sec-cap-${existingSection?.id ?? "new"}`}
            name="capacity"
            type="number"
            min={1}
            defaultValue={existingSection?.capacity ?? 40}
            required
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`sec-shift-${existingSection?.id ?? "new"}`}>
          Shift
        </Label>
        <Select
          id={`sec-shift-${existingSection?.id ?? "new"}`}
          name="shift"
          defaultValue={existingSection?.shift ?? shiftsEnabled[0] ?? "morning"}
        >
          {(["morning", "evening"] as const).map((shift) => (
            <option key={shift} value={shift}>
              {SHIFT_LABELS[shift]}
              {shiftsEnabled.includes(shift) ? "" : " (Currently Disabled)"}
            </option>
          ))}
        </Select>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`sec-teacher-${existingSection?.id ?? "new"}`}>
          Class Teacher (Optional)
        </Label>
        <Select
          id={`sec-teacher-${existingSection?.id ?? "new"}`}
          name="classTeacherUserId"
          defaultValue={existingSection?.class_teacher_user_id ?? ""}
        >
          <option value="">Unassigned</option>
          {teachers.map((t) => (
            <option key={t.userId} value={t.userId}>
              {t.fullName}
            </option>
          ))}
        </Select>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Close
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : "Save Section"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function SectionFormDialog({
  slug,
  classes,
  teachers,
  shiftsEnabled,
  defaultClassId,
  existingSection,
}: {
  slug: string;
  classes: SchoolClass[];
  teachers: StaffMemberView[];
  shiftsEnabled: ShiftType[];
  defaultClassId?: string;
  existingSection?: SchoolSection;
}) {
  const [open, setOpen] = useState(false);
  const [sessionKey, setSessionKey] = useState(0);
  const closeDialog = useCallback(() => setOpen(false), []);

  useLayoutEffect(() => {
    return () => setOpen(false);
  }, []);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) setSessionKey((k) => k + 1);
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        {existingSection ? (
          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs">
            <Pencil className="h-3 w-3" />
            Edit
          </Button>
        ) : (
          <Button size="sm" variant="outline">
            <Plus className="h-4 w-4" />
            Add Section
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            {existingSection
              ? `Edit Section ${existingSection.name}`
              : "Create Class Section"}
          </DialogTitle>
          <DialogDescription>
            Sections organize Morning & Evening shifts and assign Class
            Teachers.
          </DialogDescription>
        </DialogHeader>
        <SectionFormBody
          key={sessionKey}
          slug={slug}
          classes={classes}
          teachers={teachers}
          shiftsEnabled={shiftsEnabled}
          defaultClassId={defaultClassId}
          existingSection={existingSection}
          onCancel={closeDialog}
          onSucceeded={closeDialog}
        />
      </DialogContent>
    </Dialog>
  );
}

export function AcademicsManager({
  slug,
  shiftsEnabled,
  initialTab = "classes",
  data,
}: {
  slug: string;
  shiftsEnabled: ShiftType[];
  initialTab?: string;
  data: SchoolAcademicsPageData;
}) {
  const normalizedInitialTab = normalizeTabParam(initialTab);
  const [prevInitialTab, setPrevInitialTab] = useState(normalizedInitialTab);
  const [activeTab, setActiveTab] = useState<string>(normalizedInitialTab);
  const [inlineNotice, setInlineNotice] = useState<SchoolActionState>({});
  const [isMutating, startTransition] = useTransition();
  const [selectedClassId, setSelectedClassId] = useState<string>(
    data.classes[0]?.id ?? ""
  );

  // Sync tab whenever URL ?tab= prop changes (including across Next.js Activity navigations)
  if (normalizedInitialTab !== prevInitialTab) {
    setPrevInitialTab(normalizedInitialTab);
    setActiveTab(normalizedInitialTab);
  }

  // Clear transient top notice when Next.js Activity hides this route
  useLayoutEffect(() => {
    return () => {
      setInlineNotice({});
    };
  }, []);

  // Keep selected class valid if classes are added or deleted
  const activeClassId = data.classes.some((c) => c.id === selectedClassId)
    ? selectedClassId
    : (data.classes[0]?.id ?? "");

  const boundCreateSubject = createSubjectAction.bind(null, slug);
  const {
    formRef: subjectFormRef,
    state: subjectState,
    pending: subjectPending,
    handleSubmit: handleSubjectSubmit,
  } = usePreservedAction(boundCreateSubject, INITIAL_STATE);

  useEffect(() => {
    if (subjectState.success) {
      subjectFormRef.current?.reset();
    }
  }, [subjectState.success, subjectFormRef]);

  const boundAssignSubject = assignClassSubjectAction.bind(null, slug);
  const {
    formRef: assignFormRef,
    state: assignState,
    pending: assignPending,
    handleSubmit: handleAssignSubmit,
  } = usePreservedAction(boundAssignSubject, INITIAL_STATE);

  const boundCreateYear = createAcademicYearAction.bind(null, slug);
  const {
    formRef: yearFormRef,
    state: yearState,
    pending: yearPending,
    handleSubmit: handleYearSubmit,
  } = usePreservedAction(boundCreateYear, INITIAL_STATE);

  useEffect(() => {
    if (yearState.success) {
      yearFormRef.current?.reset();
    }
  }, [yearState.success, yearFormRef]);

  const teacherNameById = new Map(
    data.teachers.map((t) => [t.userId, t.fullName])
  );
  const subjectById = new Map(data.subjects.map((s) => [s.id, s]));

  const nextLevelOrder =
    data.classes.length > 0
      ? Math.max(...data.classes.map((c) => c.level_order)) + 1
      : 1;

  const filteredClassSubjects = data.classSubjects.filter(
    (cs) => cs.class_id === activeClassId
  );

  function runInlineAction(fn: () => Promise<SchoolActionState>) {
    startTransition(async () => {
      const res = await fn();
      setInlineNotice(res);
    });
  }

  return (
    <div className="space-y-6">
      <SchoolActionFeedback state={inlineNotice} />

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="classes">
            <Layers className="mr-1.5 h-4 w-4" />
            Classes & Sections ({data.classes.length})
          </TabsTrigger>
          <TabsTrigger value="subjects">
            <BookOpen className="mr-1.5 h-4 w-4" />
            Subjects & Curriculum ({data.subjects.length})
          </TabsTrigger>
          <TabsTrigger value="years">
            <Calendar className="mr-1.5 h-4 w-4" />
            Academic Years ({data.years.length})
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Classes & Sections */}
        <TabsContent value="classes" className="space-y-4">
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-lg">
                  Classes, Shifts & Sections
                </CardTitle>
                <CardDescription>
                  Starter Pakistani classes (Playgroup–Class 10) and Morning /
                  Evening sections are pre-loaded. Customize tuition defaults or
                  assign Class Teachers.
                </CardDescription>
              </div>
              <div className="flex flex-wrap gap-2">
                {data.classes.length > 0 ? (
                  <SectionFormDialog
                    slug={slug}
                    classes={data.classes}
                    teachers={data.teachers}
                    shiftsEnabled={shiftsEnabled}
                  />
                ) : null}
                <ClassFormDialog
                  slug={slug}
                  nextLevelOrder={nextLevelOrder}
                />
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {data.classes.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No classes configured yet. Click &ldquo;Add Class&rdquo; to
                  start.
                </p>
              ) : (
                data.classes.map((cls) => {
                  const classSections = data.sections.filter(
                    (s) => s.class_id === cls.id
                  );
                  const enrolled = data.studentCountsByClass[cls.id] ?? 0;

                  return (
                    <div
                      key={cls.id}
                      className="rounded-xl border border-border p-4 space-y-3"
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <Badge variant="outline" className="tabular-nums">
                              #{cls.level_order}
                            </Badge>
                            <h3 className="text-base font-semibold">
                              {cls.name}
                            </h3>
                            <Badge variant="secondary" className="tabular-nums">
                              {formatPKR(cls.default_monthly_fee_pkr)}/mo
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {enrolled} active students • {classSections.length}{" "}
                            sections
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <SectionFormDialog
                            slug={slug}
                            classes={data.classes}
                            teachers={data.teachers}
                            shiftsEnabled={shiftsEnabled}
                            defaultClassId={cls.id}
                          />
                          <ClassFormDialog
                            slug={slug}
                            existingClass={cls}
                            nextLevelOrder={nextLevelOrder}
                          />
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={isMutating || enrolled > 0}
                            onClick={() =>
                              runInlineAction(() =>
                                deleteSchoolClassAction(slug, cls.id)
                              )
                            }
                            aria-label={`Delete class ${cls.name}`}
                            title={
                              enrolled > 0
                                ? "Cannot delete class with active students"
                                : "Delete class"
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5 text-destructive" />
                          </Button>
                        </div>
                      </div>

                      {classSections.length > 0 ? (
                        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                          {classSections.map((sec) => {
                            const secEnrolled =
                              data.studentCountsBySection[sec.id] ?? 0;
                            const teacherName = sec.class_teacher_user_id
                              ? teacherNameById.get(sec.class_teacher_user_id)
                              : null;

                            return (
                              <div
                                key={sec.id}
                                className="flex items-center justify-between gap-2 rounded-lg bg-secondary/40 px-3 py-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <p className="font-medium">
                                    Section {sec.name} •{" "}
                                    <span className="capitalize">
                                      {sec.shift}
                                    </span>
                                  </p>
                                  <p className="truncate text-muted-foreground">
                                    Cap {secEnrolled}/{sec.capacity}
                                    {teacherName ? ` • ${teacherName}` : ""}
                                  </p>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <SectionFormDialog
                                    slug={slug}
                                    classes={data.classes}
                                    teachers={data.teachers}
                                    shiftsEnabled={shiftsEnabled}
                                    existingSection={sec}
                                  />
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-7 px-1.5"
                                    disabled={isMutating || secEnrolled > 0}
                                    aria-label={`Delete section ${sec.name}`}
                                    onClick={() =>
                                      runInlineAction(() =>
                                        deleteSchoolSectionAction(slug, sec.id)
                                      )
                                    }
                                  >
                                    <Trash2 className="h-3 w-3 text-destructive" />
                                  </Button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : null}
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 2: Subjects & Class Curriculum */}
        <TabsContent value="subjects" className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <CardTitle className="text-lg">School Subjects</CardTitle>
                  <CardDescription>
                    Add individual subjects or load standard Pakistani subjects.
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={isMutating}
                  onClick={() =>
                    runInlineAction(() =>
                      seedDefaultPakistaniSubjectsAction(slug)
                    )
                  }
                >
                  <Sparkles className="h-4 w-4" />
                  Load Standard Subjects
                </Button>
              </CardHeader>
              <CardContent className="space-y-4">
                <form
                  ref={subjectFormRef}
                  onSubmit={handleSubjectSubmit}
                  className="space-y-3"
                >
                  <SchoolActionFeedback state={subjectState} />
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Input
                      name="name"
                      placeholder="Subject Name (e.g. Physics)"
                      required
                    />
                    <Input
                      name="code"
                      placeholder="Code (PHY)"
                      className="sm:w-28"
                    />
                    <Button
                      type="submit"
                      disabled={subjectPending}
                      className="shrink-0"
                    >
                      {subjectPending ? "Adding..." : "Add"}
                    </Button>
                  </div>
                </form>

                {data.subjects.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No subjects created yet. Click &ldquo;Load Standard
                    Subjects&rdquo; to add English, Urdu, Math, Islamiat,
                    Science, Pak Studies, CS & Nazra.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {data.subjects.map((sub) => (
                      <div
                        key={sub.id}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-secondary/40 px-2.5 py-1.5 text-xs"
                      >
                        <span className="font-medium">{sub.name}</span>
                        {sub.code ? (
                          <code className="text-[10px] text-muted-foreground">
                            {sub.code}
                          </code>
                        ) : null}
                        <button
                          type="button"
                          disabled={isMutating}
                          onClick={() =>
                            runInlineAction(() =>
                              deleteSubjectAction(slug, sub.id)
                            )
                          }
                          className="ml-1 text-muted-foreground hover:text-destructive cursor-pointer"
                          aria-label={`Delete ${sub.name}`}
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-lg">
                  Assign Subject to Class Curriculum
                </CardTitle>
                <CardDescription>
                  Set subject total/passing marks and assign the subject teacher
                  per class.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <form
                  ref={assignFormRef}
                  onSubmit={handleAssignSubmit}
                  className="space-y-3"
                >
                  <SchoolActionFeedback state={assignState} />

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label htmlFor="assign-class">Class</Label>
                      <Select
                        id="assign-class"
                        name="classId"
                        value={activeClassId}
                        onChange={(e) => setSelectedClassId(e.target.value)}
                      >
                        {data.classes.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="assign-subject">Subject</Label>
                      <Select id="assign-subject" name="subjectId">
                        {data.subjects.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="assign-total">Total Marks</Label>
                      <Input
                        id="assign-total"
                        name="totalMarks"
                        type="number"
                        defaultValue={100}
                        required
                      />
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="assign-pass">Passing Marks</Label>
                      <Input
                        id="assign-pass"
                        name="passingMarks"
                        type="number"
                        defaultValue={33}
                        required
                      />
                    </div>

                    <div className="space-y-1 sm:col-span-2">
                      <Label htmlFor="assign-teacher">
                        Subject Teacher (Optional)
                      </Label>
                      <Select id="assign-teacher" name="teacherUserId">
                        <option value="">Unassigned</option>
                        {data.teachers.map((t) => (
                          <option key={t.userId} value={t.userId}>
                            {t.fullName}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>

                  <Button
                    type="submit"
                    size="sm"
                    disabled={
                      assignPending ||
                      data.classes.length === 0 ||
                      data.subjects.length === 0
                    }
                  >
                    {assignPending ? "Assigning..." : "Save Class Curriculum"}
                  </Button>
                </form>

                <div className="border-t border-border pt-3 space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Assigned to{" "}
                    {data.classes.find((c) => c.id === activeClassId)?.name ??
                      "Selected Class"}
                  </p>
                  {filteredClassSubjects.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      No subjects assigned to this class yet.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {filteredClassSubjects.map((cs) => {
                        const sub = subjectById.get(cs.subject_id);
                        const teacherName = cs.teacher_user_id
                          ? teacherNameById.get(cs.teacher_user_id)
                          : null;

                        return (
                          <div
                            key={cs.id}
                            className="flex items-center justify-between rounded-lg bg-secondary/40 px-3 py-2 text-xs"
                          >
                            <div>
                              <span className="font-medium">
                                {sub?.name ?? "Subject"}
                              </span>
                              <span className="text-muted-foreground">
                                {" "}
                                • {cs.passing_marks}/{cs.total_marks} marks
                                {teacherName ? ` • ${teacherName}` : ""}
                              </span>
                            </div>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 px-1.5"
                              disabled={isMutating}
                              aria-label={`Remove ${sub?.name ?? "subject"} from class`}
                              onClick={() =>
                                runInlineAction(() =>
                                  removeClassSubjectAction(slug, cs.id)
                                )
                              }
                            >
                              <Trash2 className="h-3.5 w-3.5 text-destructive" />
                            </Button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Tab 3: Academic Years */}
        <TabsContent value="years" className="space-y-4">
          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="text-lg">Academic Sessions</CardTitle>
                <CardDescription>
                  One active session is used across admissions, fee schedules,
                  and promotions.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Session</TableHead>
                      <TableHead>Dates</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.years.map((yr) => (
                      <TableRow key={yr.id}>
                        <TableCell className="font-medium">{yr.name}</TableCell>
                        <TableCell className="text-xs text-muted-foreground font-mono">
                          {yr.start_date} → {yr.end_date}
                        </TableCell>
                        <TableCell>
                          {yr.is_current ? (
                            <Badge variant="success">Current Session</Badge>
                          ) : (
                            <Badge variant="outline">Archived / Upcoming</Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          {!yr.is_current ? (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={isMutating}
                              onClick={() =>
                                runInlineAction(() =>
                                  setCurrentAcademicYearAction(slug, yr.id)
                                )
                              }
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Set Current
                            </Button>
                          ) : null}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Add Academic Year</CardTitle>
                <CardDescription className="text-xs">
                  Create upcoming academic calendars (April–March in Pakistan).
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form
                  ref={yearFormRef}
                  onSubmit={handleYearSubmit}
                  className="space-y-3"
                >
                  <SchoolActionFeedback state={yearState} />
                  <div className="space-y-1">
                    <Label htmlFor="yr-name">Session Name</Label>
                    <Input
                      id="yr-name"
                      name="name"
                      placeholder="2027-2028"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="yr-start">Start Date</Label>
                    <Input
                      id="yr-start"
                      name="startDate"
                      type="date"
                      defaultValue="2027-04-01"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="yr-end">End Date</Label>
                    <Input
                      id="yr-end"
                      name="endDate"
                      type="date"
                      defaultValue="2028-03-31"
                      required
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs pt-1 cursor-pointer">
                    <input
                      type="checkbox"
                      name="isCurrent"
                      className="h-4 w-4 accent-primary"
                    />
                    Make this the active session immediately
                  </label>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={yearPending}
                    className="w-full"
                  >
                    {yearPending ? "Adding..." : "Create Session"}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
