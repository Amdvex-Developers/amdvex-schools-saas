"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import { TenantLink } from "@/components/tenant/tenant-link";
import { ArrowLeft, Clock, Plus, Trash2 } from "lucide-react";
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
import {
  deleteTimetableSlotAction,
  upsertTimetableSlotAction,
  type AcademicsOpsActionState,
} from "@/lib/academics-ops/actions";
import type { TeacherWorkspaceData } from "@/lib/academics-ops/queries";
import { DAY_OF_WEEK_LABELS, normalizeHhMm } from "@/lib/academics-ops/schemas";
import { SHIFT_LABELS } from "@/lib/pk-format";
import { usePreservedAction } from "@/lib/use-preserved-action";
import type { AppRole, ShiftType } from "@/types/database";

const INITIAL_STATE: AcademicsOpsActionState = {};

function AddTimetableSlotFormBody({
  slug,
  shiftsEnabled,
  data,
  onCancel,
  onSucceeded,
}: {
  slug: string;
  shiftsEnabled: ShiftType[];
  data: TeacherWorkspaceData;
  onCancel: () => void;
  onSucceeded: () => void;
}) {
  const defaultYearId =
    data.years.find((y) => y.is_current)?.id ?? data.years[0]?.id ?? "";
  const [classId, setClassId] = useState(data.classes[0]?.id ?? "");
  const [sectionId, setSectionId] = useState(
    data.sections.find((s) => s.class_id === (data.classes[0]?.id ?? ""))?.id ??
      ""
  );

  const classSections = useMemo(
    () => data.sections.filter((s) => s.class_id === classId),
    [data.sections, classId]
  );

  const availableShifts: ShiftType[] =
    shiftsEnabled.length > 0 ? shiftsEnabled : ["morning"];

  const boundAction = upsertTimetableSlotAction.bind(null, slug);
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
        <div className="space-y-1.5">
          <Label htmlFor="tt-year">Academic Year</Label>
          <Select
            id="tt-year"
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
          <Label htmlFor="tt-shift">Shift</Label>
          <Select
            id="tt-shift"
            name="shift"
            defaultValue={availableShifts[0]}
          >
            {availableShifts.map((sh) => (
              <option key={sh} value={sh}>
                {SHIFT_LABELS[sh]}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="tt-class">Class</Label>
          <Select
            id="tt-class"
            name="classId"
            value={classId}
            onChange={(e) => {
              const next = e.target.value;
              setClassId(next);
              const firstSec = data.sections.find((s) => s.class_id === next);
              setSectionId(firstSec?.id ?? "");
            }}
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
          <Label htmlFor="tt-section">Section</Label>
          <Select
            id="tt-section"
            name="sectionId"
            value={sectionId}
            onChange={(e) => setSectionId(e.target.value)}
            required
          >
            {classSections.map((sec) => (
              <option key={sec.id} value={sec.id}>
                Section {sec.name} ({SHIFT_LABELS[sec.shift]})
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="tt-day">Day of Week</Label>
          <Select id="tt-day" name="dayOfWeek" defaultValue="1">
            {[1, 2, 3, 4, 5, 6].map((day) => (
              <option key={day} value={day}>
                {DAY_OF_WEEK_LABELS[day]}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="tt-period">Period #</Label>
          <Input
            id="tt-period"
            name="periodNumber"
            type="number"
            min={1}
            max={12}
            defaultValue={1}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="tt-start">Start Time</Label>
          <Input
            id="tt-start"
            name="startTime"
            type="time"
            defaultValue="08:00"
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="tt-end">End Time</Label>
          <Input
            id="tt-end"
            name="endTime"
            type="time"
            defaultValue="08:45"
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="tt-subject">Subject</Label>
          <Select
            id="tt-subject"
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
          <Label htmlFor="tt-teacher">Assigned Teacher (Conflict-Checked)</Label>
          <Select id="tt-teacher" name="teacherUserId" defaultValue="">
            <option value="">Unassigned / Visiting</option>
            {data.teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.fullName}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="tt-room">Room / Lab (Optional)</Label>
          <Input
            id="tt-room"
            name="roomLabel"
            placeholder="e.g. Room 12 / Computer Lab"
          />
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={pending || !sectionId || data.subjects.length === 0}
        >
          {pending ? "Saving..." : "Save Timetable Slot"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function TimetableWorkspace({
  slug,
  role,
  currentUserId,
  shiftsEnabled,
  data,
}: {
  slug: string;
  role: AppRole;
  currentUserId: string;
  shiftsEnabled: ShiftType[];
  data: TeacherWorkspaceData;
}) {
  const [classFilter, setClassFilter] = useState("all");
  const [shiftFilter, setShiftFilter] = useState("all");
  const [onlyMine, setOnlyMine] = useState(false);

  const [addOpen, setAddOpen] = useState(false);
  const [addSession, setAddSession] = useState(0);
  const [actionState, setActionState] = useState<AcademicsOpsActionState>({});

  useLayoutEffect(() => {
    return () => setAddOpen(false);
  }, []);

  const closeAdd = useCallback(() => setAddOpen(false), []);

  const filteredSlots = useMemo(
    () =>
      data.timetableSlots.filter((slot) => {
        if (classFilter !== "all" && slot.class_id !== classFilter) return false;
        if (shiftFilter !== "all" && slot.shift !== shiftFilter) return false;
        if (onlyMine && slot.teacher_user_id !== currentUserId) return false;
        return true;
      }),
    [data.timetableSlots, classFilter, shiftFilter, onlyMine, currentUserId]
  );

  async function handleDelete(slotId: string) {
    const res = await deleteTimetableSlotAction(slug, slotId);
    setActionState(res);
  }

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
          <Dialog
            open={addOpen}
            onOpenChange={(next) => {
              setAddOpen(next);
              if (next) setAddSession((s) => s + 1);
            }}
          >
            <DialogTrigger asChild>
              <Button size="sm">
                <Plus className="h-4 w-4" />
                Add Timetable Period
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl">
              <DialogHeader>
                <DialogTitle>Schedule Weekly Timetable Slot</DialogTitle>
                <DialogDescription>
                  Postgres conflict protection ensures a teacher cannot be
                  double-booked in two classes on the same day, shift, and
                  period.
                </DialogDescription>
              </DialogHeader>
              <AddTimetableSlotFormBody
                key={addSession}
                slug={slug}
                shiftsEnabled={shiftsEnabled}
                data={data}
                onCancel={closeAdd}
                onSucceeded={closeAdd}
              />
            </DialogContent>
          </Dialog>
        ) : null}
      </div>

      <SchoolActionFeedback state={actionState} />

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Clock className="h-4 w-4 text-primary" />
              Weekly Period Schedule ({filteredSlots.length})
            </CardTitle>
            <CardDescription className="text-xs">
              Monday–Saturday shift periods across all classes and teachers.
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="w-36"
            >
              <option value="all">All Classes</option>
              {data.classes.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.name}
                </option>
              ))}
            </Select>

            <Select
              value={shiftFilter}
              onChange={(e) => setShiftFilter(e.target.value)}
              className="w-36"
            >
              <option value="all">All Shifts</option>
              <option value="morning">Morning</option>
              <option value="evening">Evening</option>
            </Select>

            <Button
              type="button"
              size="sm"
              variant={onlyMine ? "default" : "outline"}
              onClick={() => setOnlyMine((v) => !v)}
            >
              My Periods Only
            </Button>
          </div>
        </CardHeader>

        <CardContent>
          {filteredSlots.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              No timetable periods configured for this filter.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Day & Period</TableHead>
                  <TableHead>Time</TableHead>
                  <TableHead>Class & Section</TableHead>
                  <TableHead>Subject</TableHead>
                  <TableHead>Teacher & Room</TableHead>
                  {role === "school_admin" ? (
                    <TableHead className="text-right">Remove</TableHead>
                  ) : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredSlots.map((slot) => (
                  <TableRow key={slot.id}>
                    <TableCell className="text-xs">
                      <div className="font-medium">
                        {DAY_OF_WEEK_LABELS[slot.day_of_week] ?? `Day ${slot.day_of_week}`}
                      </div>
                      <div className="text-muted-foreground">
                        Period {slot.period_number}
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {normalizeHhMm(slot.start_time)} –{" "}
                      {normalizeHhMm(slot.end_time)}
                    </TableCell>
                    <TableCell className="text-xs">
                      <div className="font-medium">
                        {slot.className} — {slot.sectionName}
                      </div>
                      <Badge variant="outline" className="mt-0.5 text-[10px]">
                        {SHIFT_LABELS[slot.shift]}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs font-semibold">
                      {slot.subjectName}
                    </TableCell>
                    <TableCell className="text-xs">
                      <div>{slot.teacherName || "Unassigned"}</div>
                      {slot.room_label ? (
                        <div className="text-muted-foreground">
                          {slot.room_label}
                        </div>
                      ) : null}
                    </TableCell>
                    {role === "school_admin" ? (
                      <TableCell className="text-right">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleDelete(slot.id)}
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
    </div>
  );
}

