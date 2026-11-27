"use client";

import { useMemo, useState } from "react";
import { TenantLink } from "@/components/tenant/tenant-link";
import { ArrowUpCircle, CheckSquare, GraduationCap } from "lucide-react";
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
import {
  bulkPromoteStudentsAction,
  type AdmissionsActionState,
} from "@/lib/admissions/actions";
import type { StudentsDirectoryData } from "@/lib/admissions/queries";
import { resolveNextPromotionClass } from "@/lib/admissions/schemas";
import { SHIFT_LABELS } from "@/lib/pk-format";
import { usePreservedAction } from "@/lib/use-preserved-action";
import type { ShiftType } from "@/types/database";

const INITIAL_STATE: AdmissionsActionState = {};

export function BulkPromotionManager({
  slug,
  shiftsEnabled,
  data,
}: {
  slug: string;
  shiftsEnabled: ShiftType[];
  data: StudentsDirectoryData;
}) {
  const initialFromClassId = data.classes[0]?.id ?? "";
  const initialSuggestedNext = resolveNextPromotionClass(
    data.classes,
    initialFromClassId
  );

  const [fromClassId, setFromClassId] = useState(initialFromClassId);
  const [fromSectionId, setFromSectionId] = useState("");
  const [targetMode, setTargetMode] = useState<"promote" | "graduate">(
    initialSuggestedNext ? "promote" : "graduate"
  );
  const [toClassId, setToClassId] = useState(initialSuggestedNext?.id ?? "");
  const [toSectionId, setToSectionId] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    data.students
      .filter((s) => s.status === "active" && s.class_id === initialFromClassId)
      .map((s) => s.id)
  );

  const boundAction = bulkPromoteStudentsAction.bind(null, slug);
  const { formRef, state, pending, handleSubmit } = usePreservedAction(
    boundAction,
    INITIAL_STATE
  );

  const sourceSections = useMemo(
    () => data.sections.filter((s) => s.class_id === fromClassId),
    [data.sections, fromClassId]
  );

  const destinationSections = useMemo(
    () => data.sections.filter((s) => s.class_id === toClassId),
    [data.sections, toClassId]
  );

  const eligibleStudents = useMemo(
    () =>
      data.students.filter(
        (s) =>
          s.status === "active" &&
          s.class_id === fromClassId &&
          (!fromSectionId || s.section_id === fromSectionId)
      ),
    [data.students, fromClassId, fromSectionId]
  );

  const activeSelectedIds = useMemo(() => {
    const eligibleSet = new Set(eligibleStudents.map((s) => s.id));
    return selectedIds.filter((id) => eligibleSet.has(id));
  }, [eligibleStudents, selectedIds]);

  const handleFromClassChange = (nextClassId: string) => {
    setFromClassId(nextClassId);
    setFromSectionId("");
    const nextSuggested = resolveNextPromotionClass(data.classes, nextClassId);
    if (nextSuggested) {
      setTargetMode("promote");
      setToClassId(nextSuggested.id);
    } else {
      setTargetMode("graduate");
      setToClassId("");
    }
    setToSectionId("");
    setSelectedIds(
      data.students
        .filter((s) => s.status === "active" && s.class_id === nextClassId)
        .map((s) => s.id)
    );
  };

  const handleFromSectionChange = (nextSecId: string) => {
    setFromSectionId(nextSecId);
    setSelectedIds(
      data.students
        .filter(
          (s) =>
            s.status === "active" &&
            s.class_id === fromClassId &&
            (!nextSecId || s.section_id === nextSecId)
        )
        .map((s) => s.id)
    );
  };

  const toggleStudent = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const availableShifts: ShiftType[] =
    shiftsEnabled.length > 0 ? shiftsEnabled : ["morning"];

  const currentYearId = data.years.find((y) => y.is_current)?.id ?? "";

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="space-y-6">
      <SchoolActionFeedback state={state} />

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Step 1: Source Class / Section */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">1. Source Class Roster</CardTitle>
            <CardDescription className="text-xs">
              Pick the current class and optional section to load active
              students.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="promo-fromClass">From Class</Label>
              <Select
                id="promo-fromClass"
                name="fromClassId"
                value={fromClassId}
                onChange={(e) => handleFromClassChange(e.target.value)}
                required
              >
                {data.classes.map((cls) => (
                  <option key={cls.id} value={cls.id}>
                    {cls.name}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="promo-fromSection">From Section</Label>
              <Select
                id="promo-fromSection"
                name="fromSectionId"
                value={fromSectionId}
                onChange={(e) => handleFromSectionChange(e.target.value)}
              >
                <option value="">All Sections in Class</option>
                {sourceSections.map((sec) => (
                  <option key={sec.id} value={sec.id}>
                    Section {sec.name} ({SHIFT_LABELS[sec.shift]})
                  </option>
                ))}
              </Select>
            </div>
          </CardContent>
        </Card>

        {/* Step 2: Target Destination */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              2. Promotion Destination
            </CardTitle>
            <CardDescription className="text-xs">
              Move selected students up to the next academic class or graduate
              senior batch.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="promo-mode">Action Mode</Label>
                <Select
                  id="promo-mode"
                  name="targetMode"
                  value={targetMode}
                  onChange={(e) =>
                    setTargetMode(e.target.value as "promote" | "graduate")
                  }
                >
                  <option value="promote">Promote to Next Class</option>
                  <option value="graduate">Mark Senior Batch Graduated</option>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="promo-year">Academic Year</Label>
                <Select
                  id="promo-year"
                  name="toAcademicYearId"
                  defaultValue={currentYearId}
                >
                  <option value="">Keep Existing Year</option>
                  {data.years.map((yr) => (
                    <option key={yr.id} value={yr.id}>
                      {yr.name}
                      {yr.is_current ? " (Current)" : ""}
                    </option>
                  ))}
                </Select>
              </div>

              {targetMode === "promote" ? (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor="promo-toClass">To Class</Label>
                    <Select
                      id="promo-toClass"
                      name="toClassId"
                      value={toClassId}
                      onChange={(e) => {
                        setToClassId(e.target.value);
                        setToSectionId("");
                      }}
                      required
                    >
                      <option value="">Select destination class</option>
                      {data.classes.map((cls) => (
                        <option key={cls.id} value={cls.id}>
                          {cls.name}
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="promo-toSection">
                      To Section (Optional)
                    </Label>
                    <Select
                      id="promo-toSection"
                      name="toSectionId"
                      value={toSectionId}
                      onChange={(e) => setToSectionId(e.target.value)}
                    >
                      <option value="">Unassigned / Assign Later</option>
                      {destinationSections.map((sec) => (
                        <option key={sec.id} value={sec.id}>
                          Section {sec.name} ({SHIFT_LABELS[sec.shift]})
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="promo-shift">Destination Shift</Label>
                    <Select
                      id="promo-shift"
                      name="toShift"
                      defaultValue={availableShifts[0]}
                    >
                      {availableShifts.map((sh) => (
                        <option key={sh} value={sh}>
                          {SHIFT_LABELS[sh]}
                        </option>
                      ))}
                    </Select>
                  </div>
                </>
              ) : null}

              <div className="space-y-1.5">
                <Label htmlFor="promo-remarks">Transition Note</Label>
                <Input
                  id="promo-remarks"
                  name="remarks"
                  placeholder="Annual Result Passed 2026"
                />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Step 3: Student Checklist */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <CheckSquare className="h-4 w-4 text-primary" />
              3. Eligible Active Students ({eligibleStudents.length})
            </CardTitle>
            <CardDescription className="text-xs">
              {activeSelectedIds.length} student(s) selected for this transition.
            </CardDescription>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setSelectedIds(eligibleStudents.map((s) => s.id))}
            >
              Select All
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setSelectedIds([])}
            >
              Clear
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={pending || activeSelectedIds.length === 0}
            >
              {targetMode === "graduate" ? (
                <GraduationCap className="h-4 w-4" />
              ) : (
                <ArrowUpCircle className="h-4 w-4" />
              )}
              {pending
                ? "Processing..."
                : targetMode === "graduate"
                  ? `Graduate ${activeSelectedIds.length} Student(s)`
                  : `Promote ${activeSelectedIds.length} Student(s)`}
            </Button>
          </div>
        </CardHeader>

        <CardContent>
          {eligibleStudents.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              No active students found in the selected class/section filter.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12">Pick</TableHead>
                  <TableHead>Admission #</TableHead>
                  <TableHead>Student</TableHead>
                  <TableHead>Father / Household</TableHead>
                  <TableHead>Current Section & Shift</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {eligibleStudents.map((st) => {
                  const isChecked = activeSelectedIds.includes(st.id);
                  return (
                    <TableRow key={st.id}>
                      <TableCell>
                        <input
                          type="checkbox"
                          name="studentIds"
                          value={st.id}
                          checked={isChecked}
                          onChange={() => toggleStudent(st.id)}
                          aria-label={`Select ${st.full_name}`}
                          className="h-4 w-4 rounded border-border accent-primary"
                        />
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {st.admission_no}
                      </TableCell>
                      <TableCell>
                        <TenantLink
                          href={`/admin/students/${st.id}`}
                          className="font-medium hover:text-primary hover:underline"
                        >
                          {st.full_name}
                        </TenantLink>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {st.family?.father_name ?? "—"} (
                        {st.family?.family_code ?? "—"})
                      </TableCell>
                      <TableCell className="text-xs">
                        <Badge variant="outline">
                          {st.sectionRow?.name ?? "Unassigned"} •{" "}
                          {SHIFT_LABELS[st.shift]}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </form>
  );
}

