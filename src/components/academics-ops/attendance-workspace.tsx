"use client";

import { useMemo, useState } from "react";
import { TenantLink } from "@/components/tenant/tenant-link";
import {
  Bell,
  BookOpen,
  CalendarCheck,
  CheckCheck,
  Clock,
  Users,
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
import {
  submitClassAttendanceAction,
  type AcademicsOpsActionState,
} from "@/lib/academics-ops/actions";
import type { TeacherWorkspaceData } from "@/lib/academics-ops/queries";
import { ATTENDANCE_STATUS_LABELS } from "@/lib/academics-ops/schemas";
import { SHIFT_LABELS } from "@/lib/pk-format";
import { usePreservedAction } from "@/lib/use-preserved-action";
import type { AttendanceStatus, ShiftType } from "@/types/database";

const INITIAL_STATE: AcademicsOpsActionState = {};

const ATTENDANCE_BADGE: Record<
  AttendanceStatus,
  "success" | "destructive" | "warning" | "outline"
> = {
  present: "success",
  absent: "destructive",
  late: "warning",
  leave: "outline",
};

export function AttendanceWorkspace({
  slug,
  shiftsEnabled,
  data,
}: {
  slug: string;
  shiftsEnabled: ShiftType[];
  data: TeacherWorkspaceData;
}) {
  const initialClassId = data.classes[0]?.id ?? "";
  const initialSection = data.sections.find((s) => s.class_id === initialClassId);
  const availableShifts: ShiftType[] =
    shiftsEnabled.length > 0 ? shiftsEnabled : ["morning"];

  const [attendanceDate, setAttendanceDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [classId, setClassId] = useState(initialClassId);
  const [sectionId, setSectionId] = useState(initialSection?.id ?? "");
  const [shift, setShift] = useState<ShiftType>(
    initialSection?.shift ?? availableShifts[0] ?? "morning"
  );
  const [queueAbsentAlerts, setQueueAbsentAlerts] = useState(true);
  const [draftStatuses, setDraftStatuses] = useState<
    Record<string, { status: AttendanceStatus; leaveReason: string }>
  >({});

  const boundAction = submitClassAttendanceAction.bind(null, slug);
  const { formRef, state, pending, handleSubmit } = usePreservedAction(
    boundAction,
    INITIAL_STATE
  );

  const classSections = useMemo(
    () => data.sections.filter((s) => s.class_id === classId),
    [data.sections, classId]
  );

  const classStudents = useMemo(
    () =>
      data.students.filter(
        (st) =>
          st.class_id === classId &&
          st.shift === shift &&
          (!sectionId || !st.section_id || st.section_id === sectionId)
      ),
    [data.students, classId, sectionId, shift]
  );

  const existingRecordMap = useMemo(() => {
    const map = new Map<
      string,
      { status: AttendanceStatus; leaveReason: string }
    >();
    for (const rec of data.attendanceRecords) {
      if (rec.attendance_date === attendanceDate && rec.shift === shift) {
        map.set(rec.student_id, {
          status: rec.status,
          leaveReason: rec.leave_reason ?? "",
        });
      }
    }
    return map;
  }, [data.attendanceRecords, attendanceDate, shift]);

  const resolvedEntries = useMemo(
    () =>
      classStudents.map((st) => {
        const draft = draftStatuses[st.id];
        const existing = existingRecordMap.get(st.id);
        return {
          studentId: st.id,
          status: draft?.status ?? existing?.status ?? ("present" as const),
          leaveReason: draft?.leaveReason ?? existing?.leaveReason ?? "",
        };
      }),
    [classStudents, draftStatuses, existingRecordMap]
  );

  const currentYearId = data.years.find((y) => y.is_current)?.id ?? "";

  const handleClassChange = (nextClassId: string) => {
    setClassId(nextClassId);
    const firstSec = data.sections.find((s) => s.class_id === nextClassId);
    setSectionId(firstSec?.id ?? "");
    if (firstSec) {
      setShift(firstSec.shift);
    }
    setDraftStatuses({});
  };

  const handleSectionChange = (nextSecId: string) => {
    setSectionId(nextSecId);
    const secObj = data.sections.find((s) => s.id === nextSecId);
    if (secObj) setShift(secObj.shift);
    setDraftStatuses({});
  };

  const setStudentStatus = (studentId: string, nextStatus: AttendanceStatus) => {
    setDraftStatuses((prev) => {
      const existing = existingRecordMap.get(studentId);
      const currReason = prev[studentId]?.leaveReason ?? existing?.leaveReason ?? "";
      return {
        ...prev,
        [studentId]: {
          status: nextStatus,
          leaveReason: currReason,
        },
      };
    });
  };

  const setStudentLeaveReason = (studentId: string, reason: string) => {
    setDraftStatuses((prev) => ({
      ...prev,
      [studentId]: {
        status: prev[studentId]?.status ?? existingRecordMap.get(studentId)?.status ?? "leave",
        leaveReason: reason,
      },
    }));
  };

  const markAllPresent = () => {
    const next: Record<string, { status: AttendanceStatus; leaveReason: string }> =
      {};
    for (const st of classStudents) {
      next[st.id] = { status: "present", leaveReason: "" };
    }
    setDraftStatuses(next);
  };

  const classMap = useMemo(
    () => new Map(data.classes.map((c) => [c.id, c.name])),
    [data.classes]
  );
  const sectionMap = useMemo(
    () => new Map(data.sections.map((s) => [s.id, s.name])),
    [data.sections]
  );

  return (
    <div className="space-y-6">
      {/* KPI Cards & Module Navigation */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2 text-xs">
              <CalendarCheck className="h-4 w-4 text-primary" />
              Today&apos;s Roll Calls
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {data.metrics.todaySessionsCount}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {data.metrics.todayPresentCount} present •{" "}
            {data.metrics.todayAbsentCount} absent today
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2 text-xs">
              <Users className="h-4 w-4 text-primary" />
              Selected Roster
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {classStudents.length} Students
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {classMap.get(classId) ?? "Class"} • {SHIFT_LABELS[shift]}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2 text-xs">
              <Clock className="h-4 w-4 text-primary" />
              Conflict-Free Timetable
            </CardDescription>
            <CardTitle className="text-base">
              {data.timetableSlots.length} Period Slot(s)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Button asChild size="sm" variant="outline" className="w-full">
              <TenantLink href="/teacher/timetable">Open Timetable</TenantLink>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2 text-xs">
              <BookOpen className="h-4 w-4 text-primary" />
              Exams & Result Cards
            </CardDescription>
            <CardTitle className="text-base">
              {data.examTerms.length} Term(s) ({data.metrics.publishedTermsCount}{" "}
              Published)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Button asChild size="sm" variant="outline" className="w-full">
              <TenantLink href="/teacher/exams">Marks & Result Cards</TenantLink>
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Fast Shift Attendance Register */}
      <Card id="attendance">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <CalendarCheck className="h-4 w-4 text-primary" />
            Fast Shift-Wise Attendance Roll Call
          </CardTitle>
          <CardDescription className="text-xs">
            All active students default to <strong>Present</strong> — tap only
            Absent, Late, or Leave exceptions and queue instant Parent absent
            notifications.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form ref={formRef} onSubmit={handleSubmit} className="space-y-4">
            <SchoolActionFeedback state={state} />
            <input type="hidden" name="academicYearId" value={currentYearId} />
            <input
              type="hidden"
              name="entriesJson"
              value={JSON.stringify(resolvedEntries)}
            />

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1.5">
                <Label htmlFor="att-date">Attendance Date</Label>
                <Input
                  id="att-date"
                  name="attendanceDate"
                  type="date"
                  value={attendanceDate}
                  onChange={(e) => {
                    setAttendanceDate(e.target.value);
                    setDraftStatuses({});
                  }}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="att-class">Class</Label>
                <Select
                  id="att-class"
                  name="classId"
                  value={classId}
                  onChange={(e) => handleClassChange(e.target.value)}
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
                <Label htmlFor="att-section">Section</Label>
                <Select
                  id="att-section"
                  name="sectionId"
                  value={sectionId}
                  onChange={(e) => handleSectionChange(e.target.value)}
                  required
                >
                  {classSections.length === 0 ? (
                    <option value="">Create a section in Academics first</option>
                  ) : (
                    classSections.map((sec) => (
                      <option key={sec.id} value={sec.id}>
                        Section {sec.name} ({SHIFT_LABELS[sec.shift]})
                      </option>
                    ))
                  )}
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="att-shift">Campus Shift</Label>
                <Select
                  id="att-shift"
                  name="shift"
                  value={shift}
                  onChange={(e) => {
                    setShift(e.target.value as ShiftType);
                    setDraftStatuses({});
                  }}
                >
                  {availableShifts.map((sh) => (
                    <option key={sh} value={sh}>
                      {SHIFT_LABELS[sh]}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            {classStudents.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                No active students found in {classMap.get(classId) ?? "this class"} for the{" "}
                {SHIFT_LABELS[shift]} shift.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-secondary/40 px-3 py-2 text-xs">
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="flex cursor-pointer items-center gap-2 font-medium text-foreground">
                      <input
                        type="checkbox"
                        name="queueAbsentAlerts"
                        checked={queueAbsentAlerts}
                        onChange={(e) => setQueueAbsentAlerts(e.target.checked)}
                        className="h-4 w-4 accent-primary"
                      />
                      Queue absent alerts to parents
                    </label>
                    {queueAbsentAlerts ? (
                      <Select
                        name="alertChannel"
                        defaultValue="whatsapp"
                        className="h-8 w-36 text-xs"
                        aria-label="Notification channel"
                      >
                        <option value="whatsapp">WhatsApp</option>
                        <option value="sms">Branded SMS</option>
                      </Select>
                    ) : null}
                  </div>

                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={markAllPresent}
                    >
                      <CheckCheck className="h-3.5 w-3.5" />
                      Mark All Present
                    </Button>
                    <Button
                      type="submit"
                      size="sm"
                      disabled={pending || !sectionId}
                    >
                      {pending ? "Saving Roll Call..." : "Save Attendance"}
                    </Button>
                  </div>
                </div>

                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Admission #</TableHead>
                      <TableHead>Student</TableHead>
                      <TableHead>Current Status</TableHead>
                      <TableHead>Quick Mark</TableHead>
                      <TableHead>Leave Note</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {classStudents.map((st, idx) => {
                      const entry = resolvedEntries[idx]!;
                      return (
                        <TableRow key={st.id}>
                          <TableCell className="font-mono text-xs">
                            {st.admission_no}
                            {st.roll_no ? ` • #${st.roll_no}` : ""}
                          </TableCell>
                          <TableCell className="text-xs">
                            <div className="font-medium">{st.full_name}</div>
                            <div className="text-muted-foreground">
                              S/O {st.fatherName}
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge variant={ATTENDANCE_BADGE[entry.status]}>
                              {ATTENDANCE_STATUS_LABELS[entry.status]}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap gap-1">
                              {(
                                ["present", "absent", "late", "leave"] as const
                              ).map((mode) => (
                                <Button
                                  key={mode}
                                  type="button"
                                  size="sm"
                                  variant={
                                    entry.status === mode ? "default" : "outline"
                                  }
                                  className="h-7 px-2.5 text-xs"
                                  onClick={() => setStudentStatus(st.id, mode)}
                                >
                                  {ATTENDANCE_STATUS_LABELS[mode]}
                                </Button>
                              ))}
                            </div>
                          </TableCell>
                          <TableCell>
                            {entry.status === "leave" ? (
                              <Input
                                value={entry.leaveReason}
                                onChange={(e) =>
                                  setStudentLeaveReason(st.id, e.target.value)
                                }
                                placeholder="Reason (optional)"
                                className="h-8 text-xs"
                              />
                            ) : (
                              <span className="text-xs text-muted-foreground">
                                —
                              </span>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </>
            )}
          </form>
        </CardContent>
      </Card>

      {/* Submitted Sessions & Absent Notification Logs */}
      <Tabs defaultValue="sessions">
        <TabsList>
          <TabsTrigger value="sessions">
            Recent Roll-Call Sessions ({data.attendanceSessions.length})
          </TabsTrigger>
          <TabsTrigger value="alerts">
            Absent Alert Logs ({data.notificationLogs.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="sessions">
          <Card>
            <CardContent className="pt-6">
              {data.attendanceSessions.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No attendance sessions recorded yet.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Class & Section</TableHead>
                      <TableHead>Shift</TableHead>
                      <TableHead>Submitted</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.attendanceSessions.map((sess) => (
                      <TableRow key={sess.id}>
                        <TableCell className="font-mono text-xs">
                          {sess.attendance_date}
                        </TableCell>
                        <TableCell className="text-xs font-medium">
                          {classMap.get(sess.class_id) ?? "Class"} — Section{" "}
                          {sectionMap.get(sess.section_id) ?? "—"}
                        </TableCell>
                        <TableCell className="text-xs">
                          {SHIFT_LABELS[sess.shift]}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {sess.submitted_at.slice(0, 16).replace("T", " ")} UTC
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="alerts">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Bell className="h-4 w-4 text-primary" />
                Queued Parent Absent Alerts
              </CardTitle>
            </CardHeader>
            <CardContent>
              {data.notificationLogs.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No parent absent notifications queued yet.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Channel</TableHead>
                      <TableHead>Recipient</TableHead>
                      <TableHead>Message Preview</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.notificationLogs.map((log) => (
                      <TableRow key={log.id}>
                        <TableCell className="text-xs uppercase font-medium">
                          {log.channel}
                        </TableCell>
                        <TableCell className="text-xs">
                          <div>{log.recipient_name || "Parent"}</div>
                          <div className="font-mono text-muted-foreground">
                            {log.recipient_phone}
                          </div>
                        </TableCell>
                        <TableCell className="max-w-md text-xs text-muted-foreground">
                          {log.rendered_body}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">{log.status}</Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

