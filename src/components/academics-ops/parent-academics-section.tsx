"use client";

import { useLayoutEffect, useMemo, useState } from "react";
import { Award, BellRing, BookOpen, CalendarCheck, CalendarDays, Clock, Download } from "lucide-react";
import { ResultCardPreviewDialog } from "@/components/academics-ops/result-card-preview-dialog";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type {
  ExamResultSummaryJoinedRow,
  ParentAcademicsData,
} from "@/lib/academics-ops/queries";
import {
  ATTENDANCE_STATUS_LABELS,
  DAY_OF_WEEK_LABELS,
  normalizeHhMm,
} from "@/lib/academics-ops/schemas";
import {
  NOTIFICATION_EVENT_LABELS,
  NOTIFICATION_STATUS_LABELS,
} from "@/lib/comms/schemas";
import { SHIFT_LABELS } from "@/lib/pk-format";
import type { AttendanceStatus, Tenant } from "@/types/database";

const ATTENDANCE_BADGE: Record<
  AttendanceStatus,
  "success" | "destructive" | "warning" | "outline"
> = {
  present: "success",
  absent: "destructive",
  late: "warning",
  leave: "outline",
};

export function ParentAcademicsSection({
  tenant,
  academics,
  selectedStudentId,
}: {
  tenant: Tenant;
  academics: ParentAcademicsData;
  selectedStudentId: string;
}) {
  const [previewSummary, setPreviewSummary] =
    useState<ExamResultSummaryJoinedRow | null>(null);

  useLayoutEffect(() => {
    return () => setPreviewSummary(null);
  }, []);

  const selectedClassIds = useMemo(() => {
    if (selectedStudentId === "all") {
      return new Set(academics.students.map((s) => s.class_id));
    }
    const target = academics.students.find((s) => s.id === selectedStudentId);
    return new Set(target ? [target.class_id] : []);
  }, [academics.students, selectedStudentId]);

  const filteredResults = useMemo(() => {
    if (selectedStudentId === "all") return academics.resultSummaries;
    return academics.resultSummaries.filter(
      (r) => r.student_id === selectedStudentId
    );
  }, [academics.resultSummaries, selectedStudentId]);

  const filteredAttendance = useMemo(() => {
    if (selectedStudentId === "all") return academics.attendanceRecords;
    return academics.attendanceRecords.filter(
      (a) => a.student_id === selectedStudentId
    );
  }, [academics.attendanceRecords, selectedStudentId]);

  const filteredTimetable = useMemo(
    () =>
      academics.timetableSlots.filter((slot) =>
        selectedClassIds.has(slot.class_id)
      ),
    [academics.timetableSlots, selectedClassIds]
  );

  const filteredDateSheet = useMemo(
    () =>
      academics.dateSheetEntries.filter((d) =>
        selectedClassIds.has(d.class_id)
      ),
    [academics.dateSheetEntries, selectedClassIds]
  );

  const filteredNotices = useMemo(() => {
    if (selectedStudentId === "all") return academics.notificationLogs;
    return academics.notificationLogs.filter(
      (n) => n.student_id === selectedStudentId
    );
  }, [academics.notificationLogs, selectedStudentId]);

  return (
    <div id="academics" className="space-y-4">
      <Tabs defaultValue="results">
        <TabsList>
          <TabsTrigger value="results">
            Result Cards ({filteredResults.length})
          </TabsTrigger>
          <TabsTrigger value="attendance">
            Attendance History ({filteredAttendance.length})
          </TabsTrigger>
          <TabsTrigger value="timetable">
            Class Timetable ({filteredTimetable.length})
          </TabsTrigger>
          <TabsTrigger value="datesheet">
            Exam Date Sheet ({filteredDateSheet.length})
          </TabsTrigger>
          <TabsTrigger value="notices">
            School Notices ({filteredNotices.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="results">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Award className="h-4 w-4 text-primary" />
                Published Academic Result Cards
              </CardTitle>
              <CardDescription className="text-xs">
                Official examination transcripts with subject marks, class rank,
                attendance rate, and downloadable A4 PDF.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {filteredResults.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No published examination result cards available for this child
                  yet.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Exam Term</TableHead>
                      <TableHead>Student</TableHead>
                      <TableHead>Marks</TableHead>
                      <TableHead>Grade & Position</TableHead>
                      <TableHead className="text-right">Report Card</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredResults.map((res) => (
                      <TableRow key={res.id}>
                        <TableCell className="text-xs font-semibold">
                          {res.termName}
                        </TableCell>
                        <TableCell className="text-xs">
                          <div className="font-medium">{res.studentName}</div>
                          <div className="text-muted-foreground">
                            {res.className}
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {res.obtained_marks} / {res.total_marks}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1.5">
                            <Badge variant="success">
                              {res.grade} ({res.percentage.toFixed(1)}%)
                            </Badge>
                            {res.class_position ? (
                              <Badge variant="outline">
                                Rank #{res.class_position}
                              </Badge>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setPreviewSummary(res)}
                            >
                              <BookOpen className="h-3.5 w-3.5" />
                              View Card
                            </Button>
                            <Button asChild size="sm" variant="outline">
                              <a
                                href={`/api/results/${res.id}/pdf?download=1`}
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

        <TabsContent value="attendance">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <CalendarCheck className="h-4 w-4 text-primary" />
                Daily Attendance Records
              </CardTitle>
            </CardHeader>
            <CardContent>
              {filteredAttendance.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No attendance entries recorded yet.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Student</TableHead>
                      <TableHead>Shift</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Remarks</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredAttendance.map((rec) => (
                      <TableRow key={rec.id}>
                        <TableCell className="font-mono text-xs">
                          {rec.attendance_date}
                        </TableCell>
                        <TableCell className="text-xs">
                          <div className="font-medium">{rec.studentName}</div>
                          <div className="text-muted-foreground">
                            {rec.className}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs">
                          {SHIFT_LABELS[rec.shift]}
                        </TableCell>
                        <TableCell>
                          <Badge variant={ATTENDANCE_BADGE[rec.status]}>
                            {ATTENDANCE_STATUS_LABELS[rec.status]}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {rec.leave_reason || "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="timetable">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Clock className="h-4 w-4 text-primary" />
                Class Weekly Timetable
              </CardTitle>
            </CardHeader>
            <CardContent>
              {filteredTimetable.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Timetable slots have not been published for your child&apos;s
                  class yet.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Day & Period</TableHead>
                      <TableHead>Timing</TableHead>
                      <TableHead>Class</TableHead>
                      <TableHead>Subject & Teacher</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredTimetable.map((slot) => (
                      <TableRow key={slot.id}>
                        <TableCell className="text-xs">
                          <div className="font-medium">
                            {DAY_OF_WEEK_LABELS[slot.day_of_week]}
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
                          {slot.className} — {slot.sectionName} (
                          {SHIFT_LABELS[slot.shift]})
                        </TableCell>
                        <TableCell className="text-xs">
                          <div className="font-semibold">
                            {slot.subjectName}
                          </div>
                          <div className="text-muted-foreground">
                            {slot.teacherName || "Teacher"}
                            {slot.room_label ? ` • ${slot.room_label}` : ""}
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

        <TabsContent value="datesheet">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <CalendarDays className="h-4 w-4 text-primary" />
                Published Examination Date Sheet
              </CardTitle>
            </CardHeader>
            <CardContent>
              {filteredDateSheet.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No published exam date sheet papers available yet.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date & Time</TableHead>
                      <TableHead>Class & Subject</TableHead>
                      <TableHead>Marks & Passing</TableHead>
                      <TableHead>Room & Shift</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredDateSheet.map((entry) => (
                      <TableRow key={entry.id}>
                        <TableCell className="font-mono text-xs">
                          <div>{entry.exam_date}</div>
                          <div className="text-muted-foreground">
                            {normalizeHhMm(entry.start_time)} –{" "}
                            {normalizeHhMm(entry.end_time)}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs">
                          <div className="font-semibold">
                            {entry.subjectName}
                          </div>
                          <div className="text-muted-foreground">
                            {entry.className}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs">
                          {entry.total_marks} (Pass {entry.passing_marks})
                        </TableCell>
                        <TableCell className="text-xs">
                          {SHIFT_LABELS[entry.shift]}
                          {entry.room_label ? ` • ${entry.room_label}` : ""}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="notices">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <BellRing className="h-4 w-4 text-primary" />
                Campus SMS &amp; WhatsApp Notices
              </CardTitle>
              <CardDescription className="text-xs">
                Official absence alerts, fee reminders, exam announcements, and
                campus circulars sent for your children.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {filteredNotices.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No campus SMS or WhatsApp notices recorded for this student
                  yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {filteredNotices.map((notice) => (
                    <div
                      key={notice.id}
                      className="rounded-lg border border-border p-3 text-xs space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="outline">
                            {NOTIFICATION_EVENT_LABELS[notice.event_type]}
                          </Badge>
                          <Badge variant="secondary" className="uppercase">
                            {notice.channel}
                          </Badge>
                          <span className="font-medium">
                            {notice.studentName}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge
                            variant={
                              notice.status === "delivered" ||
                              notice.status === "sent"
                                ? "success"
                                : notice.status === "failed"
                                  ? "destructive"
                                  : "warning"
                            }
                          >
                            {NOTIFICATION_STATUS_LABELS[notice.status]}
                          </Badge>
                          <span className="font-mono text-[11px] text-muted-foreground">
                            {new Date(notice.created_at).toLocaleDateString(
                              "en-PK"
                            )}
                          </span>
                        </div>
                      </div>
                      <p className="text-foreground">{notice.rendered_body}</p>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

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

