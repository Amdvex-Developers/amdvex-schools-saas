"use client";

import { Award, Download, Printer } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ExamResultSummaryJoinedRow } from "@/lib/academics-ops/queries";
import type { Tenant } from "@/types/database";

export function ResultCardPreviewDialog({
  summary,
  tenant,
  open,
  onOpenChange,
}: {
  summary: ExamResultSummaryJoinedRow | null;
  tenant: Pick<
    Tenant,
    "name" | "city" | "province" | "address" | "phone" | "primary_color"
  >;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  if (!summary) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader className="print:hidden">
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <Award className="h-4 w-4 text-primary" />
            Result Card — {summary.studentName}
            <Badge variant={summary.isPublished ? "success" : "warning"}>
              {summary.isPublished ? "Published" : "Draft Preview"}
            </Badge>
          </DialogTitle>
          <DialogDescription>
            {summary.termName} • {summary.className}
            {summary.sectionName ? ` - ${summary.sectionName}` : ""}
          </DialogDescription>
        </DialogHeader>

        <div
          className="rounded-xl border-2 bg-white p-6 text-slate-900 shadow-2xs"
          style={{ borderColor: tenant.primary_color || "#0f766e" }}
        >
          <div className="border-b border-slate-200 pb-4 text-center">
            <h2
              className="text-lg font-bold uppercase tracking-wide"
              style={{ color: tenant.primary_color || "#0f766e" }}
            >
              {tenant.name}
            </h2>
            <p className="text-xs text-slate-600">
              {[tenant.address, `${tenant.city}, ${tenant.province}`, tenant.phone]
                .filter(Boolean)
                .join(" • ")}
            </p>
            <div className="mt-3">
              <span
                className="inline-block rounded-md px-4 py-1 text-xs font-bold uppercase tracking-widest text-white"
                style={{ backgroundColor: tenant.primary_color || "#0f766e" }}
              >
                {summary.termName} — Progress Report
              </span>
            </div>
          </div>

          <div className="mt-4 grid gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs sm:grid-cols-2">
            <div>
              <span className="text-slate-500">Student Name:</span>{" "}
              <strong className="text-slate-900">{summary.studentName}</strong>
            </div>
            <div>
              <span className="text-slate-500">Admission No.:</span>{" "}
              <span className="font-mono font-semibold">{summary.admissionNo}</span>
            </div>
            <div>
              <span className="text-slate-500">Father Name:</span>{" "}
              <strong className="text-slate-900">{summary.fatherName}</strong>
            </div>
            <div>
              <span className="text-slate-500">Class / Section:</span>{" "}
              <span>
                {summary.className}
                {summary.sectionName ? ` - ${summary.sectionName}` : ""}
              </span>
            </div>
            <div>
              <span className="text-slate-500">Class Position:</span>{" "}
              <strong className="text-primary">
                {summary.class_position
                  ? `#${summary.class_position} of ${summary.totalClassStudents}`
                  : "—"}
              </strong>
            </div>
            <div>
              <span className="text-slate-500">Attendance Rate:</span>{" "}
              <span>
                {summary.attendance_percentage !== null
                  ? `${summary.attendance_percentage.toFixed(1)}%`
                  : "—"}
              </span>
            </div>
          </div>

          <div className="mt-4 overflow-hidden rounded-lg border border-slate-200 text-xs">
            <div className="grid grid-cols-12 bg-slate-100 px-3 py-2 font-semibold text-slate-700">
              <div className="col-span-5">Subject</div>
              <div className="col-span-2 text-right">Max</div>
              <div className="col-span-2 text-right">Obtained</div>
              <div className="col-span-3 text-right">Remarks</div>
            </div>
            <div className="divide-y divide-slate-100">
              {summary.subjectMarks.length === 0 ? (
                <div className="px-3 py-4 text-center text-slate-500">
                  No individual subject marks recorded for this student yet.
                </div>
              ) : (
                summary.subjectMarks.map((sub) => (
                  <div
                    key={sub.subjectId}
                    className="grid grid-cols-12 px-3 py-1.5"
                  >
                    <div className="col-span-5 font-medium">{sub.subjectName}</div>
                    <div className="col-span-2 text-right font-mono">
                      {sub.maxMarks}
                    </div>
                    <div className="col-span-2 text-right font-mono font-semibold">
                      {sub.isAbsent
                        ? "Absent"
                        : sub.obtainedMarks !== null
                          ? sub.obtainedMarks
                          : "—"}
                    </div>
                    <div className="col-span-3 text-right text-slate-500">
                      {sub.remarks || (sub.isAbsent ? "Absent" : "Passed")}
                    </div>
                  </div>
                ))
              )}
              <div className="grid grid-cols-12 bg-slate-50 px-3 py-2 font-bold text-slate-900">
                <div className="col-span-5">Grand Aggregate</div>
                <div className="col-span-2 text-right font-mono">
                  {summary.total_marks}
                </div>
                <div className="col-span-2 text-right font-mono">
                  {summary.obtained_marks}
                </div>
                <div className="col-span-3 text-right text-emerald-700">
                  {summary.percentage.toFixed(1)}% • Grade {summary.grade}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4 rounded-lg border border-slate-200 p-3 text-xs">
            <p className="font-semibold text-slate-600">
              Class Teacher Narrative Remarks
            </p>
            <p className="mt-1 text-slate-800">
              {summary.teacher_narrative_remarks ||
                `Consistent progress shown in ${summary.termName}.`}
            </p>
          </div>
        </div>

        <DialogFooter className="print:hidden">
          <Button asChild variant="outline" size="sm">
            <a
              href={`/api/results/${summary.id}/pdf?download=1`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Download className="h-4 w-4" />
              Download A4 PDF
            </a>
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => window.print()}
          >
            <Printer className="h-4 w-4" />
            Print Result Card
          </Button>
          <Button type="button" size="sm" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

