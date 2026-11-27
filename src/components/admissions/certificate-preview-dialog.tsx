"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Download, ExternalLink, Printer, ShieldAlert, ShieldCheck } from "lucide-react";
import { SchoolActionFeedback } from "@/components/school-admin/action-feedback";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  issueCertificateAction,
  type AdmissionsActionState,
} from "@/lib/admissions/actions";
import type { StudentDirectoryRow } from "@/lib/admissions/queries";
import { CERTIFICATE_TYPE_LABELS } from "@/lib/admissions/schemas";
import { usePreservedAction } from "@/lib/use-preserved-action";
import type {
  CertificateType,
  SchoolClass,
  StudentCertificate,
  Tenant,
} from "@/types/database";

const INITIAL_STATE: AdmissionsActionState = {};

export interface CertificatePrintableData {
  cert: StudentCertificate;
  studentName: string;
  admissionNo: string;
  dateOfBirth: string;
  admissionDate: string;
  bFormNo: string | null;
  fatherName: string;
  fatherCnic: string;
  qrSvg: string;
  verificationUrl: string;
  tenant: Pick<
    Tenant,
    | "name"
    | "city"
    | "province"
    | "address"
    | "phone"
    | "registration_no"
    | "emis_code"
    | "primary_color"
  >;
}

export function IssueCertificateFormBody({
  slug,
  students,
  fixedStudentId,
  classes,
  defaultType = "bonafide",
  onCancel,
  onSucceeded,
}: {
  slug: string;
  students: StudentDirectoryRow[];
  fixedStudentId?: string;
  classes: SchoolClass[];
  defaultType?: CertificateType;
  onCancel: () => void;
  onSucceeded: () => void;
}) {
  const [selectedStudentId, setSelectedStudentId] = useState(
    fixedStudentId ?? students[0]?.id ?? ""
  );
  const [certType, setCertType] = useState<CertificateType>(defaultType);
  const [markLeft, setMarkLeft] = useState(defaultType === "slc");

  const classMap = useMemo(
    () => new Map(classes.map((c) => [c.id, c.name])),
    [classes]
  );

  const selectedStudent = useMemo(
    () => students.find((s) => s.id === selectedStudentId) ?? null,
    [students, selectedStudentId]
  );

  const suggestedClassName = selectedStudent
    ? classMap.get(selectedStudent.class_id) ??
      selectedStudent.classRow?.name ??
      ""
    : "";

  const boundAction = issueCertificateAction.bind(null, slug);
  const { formRef, state, pending, handleSubmit } = usePreservedAction(
    boundAction,
    INITIAL_STATE
  );

  useEffect(() => {
    if (state.success) {
      const timer = setTimeout(onSucceeded, 700);
      return () => clearTimeout(timer);
    }
  }, [state.success, onSucceeded]);

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="space-y-4">
      <SchoolActionFeedback state={state} />

      {fixedStudentId ? (
        <input type="hidden" name="studentId" value={fixedStudentId} />
      ) : (
        <div className="space-y-1.5">
          <Label htmlFor="cert-studentId">Student</Label>
          <Select
            id="cert-studentId"
            name="studentId"
            value={selectedStudentId}
            onChange={(e) => setSelectedStudentId(e.target.value)}
            required
          >
            {students.length === 0 ? (
              <option value="">No students enrolled yet</option>
            ) : (
              students.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.full_name} ({st.admission_no} —{" "}
                  {st.classRow?.name ?? "Class"})
                </option>
              ))
            )}
          </Select>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="cert-type">Certificate Type</Label>
          <Select
            id="cert-type"
            name="certificateType"
            value={certType}
            onChange={(e) => {
              const next = e.target.value as CertificateType;
              setCertType(next);
              setMarkLeft(next === "slc");
            }}
          >
            <option value="slc">School Leaving Certificate (SLC)</option>
            <option value="character">Character Certificate</option>
            <option value="bonafide">Bonafide Student Letter</option>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="cert-date">Issue Date</Label>
          <Input
            id="cert-date"
            name="issueDate"
            type="date"
            defaultValue={new Date().toISOString().slice(0, 10)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="cert-class">Class / Last Class Attended</Label>
          <Input
            id="cert-class"
            name="lastClassName"
            key={selectedStudentId}
            defaultValue={suggestedClassName}
            placeholder="e.g. Grade 8"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="cert-conduct">Conduct / Character Rating</Label>
          <Select id="cert-conduct" name="conductRating" defaultValue="Very Good">
            <option value="Excellent">Excellent</option>
            <option value="Very Good">Very Good</option>
            <option value="Good">Good</option>
            <option value="Satisfactory">Satisfactory</option>
          </Select>
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="cert-remarks">Official Remarks (Optional)</Label>
          <Textarea
            id="cert-remarks"
            name="remarks"
            rows={2}
            placeholder="All dues cleared; active in academics and co-curricular activities..."
          />
        </div>
      </div>

      {certType === "slc" ? (
        <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-amber-50/70 p-2.5 text-xs font-medium text-amber-950">
          <input
            type="checkbox"
            name="markStudentLeft"
            checked={markLeft}
            onChange={(e) => setMarkLeft(e.target.checked)}
            className="h-4 w-4 rounded border-amber-400 accent-primary"
          />
          Also update student status to &ldquo;Left (SLC)&rdquo;
        </label>
      ) : null}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending || !selectedStudentId}>
          {pending ? "Issuing Certificate..." : "Issue & Generate QR"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function CertificatePreviewDialog({
  data,
  open,
  onOpenChange,
}: {
  data: CertificatePrintableData | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  if (!data) return null;

  const { cert, tenant } = data;
  const classText = cert.last_class_name || "enrolled class";

  const bodyText: Record<CertificateType, string> = {
    slc: `This is to certify that ${data.studentName}, son/daughter of Mr. ${data.fatherName}, bearing Admission No. ${data.admissionNo}, was a bona fide student of ${tenant.name} in ${classText} since ${data.admissionDate}. All school dues up to date have been settled and he/she leaves the campus cleanly.`,
    character: `This is to certify that ${data.studentName}, son/daughter of Mr. ${data.fatherName}, bearing Admission No. ${data.admissionNo}, studied at ${tenant.name} in ${classText}. Throughout his/her enrollment, his/her discipline and moral conduct were observed to be "${cert.conduct_rating || "Good"}".`,
    bonafide: `This is to certify that ${data.studentName}, son/daughter of Mr. ${data.fatherName}, bearing Admission No. ${data.admissionNo}, is a bona fide student currently studying at ${tenant.name} in ${classText}. This letter is issued upon parent request for official verification.`,
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader className="print:hidden">
          <DialogTitle className="flex items-center gap-2">
            {cert.certificate_no} — {CERTIFICATE_TYPE_LABELS[cert.certificate_type]}
            {cert.revoked_at ? (
              <Badge variant="destructive">Revoked</Badge>
            ) : (
              <Badge variant="success">Active QR Verification</Badge>
            )}
          </DialogTitle>
          <DialogDescription>
            Official school letterhead with scannable verification QR. Print or
            download A4 PDF for guardian handover.
          </DialogDescription>
        </DialogHeader>

        {/* Official Letterhead Preview */}
        <div
          className="rounded-xl border-2 bg-white p-6 text-slate-900 shadow-xs"
          style={{ borderColor: tenant.primary_color || "#0f766e" }}
        >
          <div className="border-b border-slate-200 pb-4 text-center">
            <h2
              className="text-xl font-bold uppercase tracking-wide"
              style={{ color: tenant.primary_color || "#0f766e" }}
            >
              {tenant.name}
            </h2>
            <p className="text-xs text-slate-600">
              {[tenant.address, `${tenant.city}, ${tenant.province}`]
                .filter(Boolean)
                .join(" • ")}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              {[
                tenant.registration_no ? `Reg No: ${tenant.registration_no}` : null,
                tenant.emis_code ? `EMIS: ${tenant.emis_code}` : null,
                tenant.phone ? `Tel: ${tenant.phone}` : null,
              ]
                .filter(Boolean)
                .join("  |  ")}
            </p>
          </div>

          <div className="my-4 text-center">
            <span
              className="inline-block rounded-md px-5 py-1.5 text-xs font-bold uppercase tracking-widest text-white"
              style={{ backgroundColor: tenant.primary_color || "#0f766e" }}
            >
              {CERTIFICATE_TYPE_LABELS[cert.certificate_type]}
            </span>
          </div>

          {cert.revoked_at ? (
            <div className="mb-4 flex items-center justify-center gap-2 rounded-md border border-red-200 bg-red-50 py-1.5 text-xs font-bold uppercase text-red-700">
              <ShieldAlert className="h-4 w-4" />
              Revoked on {cert.revoked_at.slice(0, 10)}
            </div>
          ) : null}

          <div className="mb-4 flex justify-between text-xs font-semibold text-slate-700">
            <span>Certificate No: {cert.certificate_no}</span>
            <span>Issue Date: {cert.issue_date}</span>
          </div>

          <p className="mb-5 font-serif text-sm leading-relaxed text-slate-800">
            {bodyText[cert.certificate_type]}
          </p>

          <div className="mb-5 grid grid-cols-2 gap-x-6 gap-y-2 rounded-lg border border-slate-200 bg-slate-50/60 p-3 text-xs">
            <div>
              <span className="text-slate-500">Student Name:</span>{" "}
              <strong className="text-slate-900">{data.studentName}</strong>
            </div>
            <div>
              <span className="text-slate-500">Father Name:</span>{" "}
              <strong className="text-slate-900">{data.fatherName}</strong>
            </div>
            <div>
              <span className="text-slate-500">Admission No.:</span>{" "}
              <span className="font-mono font-medium">{data.admissionNo}</span>
            </div>
            <div>
              <span className="text-slate-500">Father CNIC:</span>{" "}
              <span className="font-mono">{data.fatherCnic}</span>
            </div>
            <div>
              <span className="text-slate-500">Date of Birth:</span>{" "}
              <span>{data.dateOfBirth}</span>
            </div>
            <div>
              <span className="text-slate-500">Student B-Form:</span>{" "}
              <span className="font-mono">{data.bFormNo || "—"}</span>
            </div>
            <div>
              <span className="text-slate-500">Class:</span>{" "}
              <span>{classText}</span>
            </div>
            <div>
              <span className="text-slate-500">Conduct:</span>{" "}
              <span>{cert.conduct_rating || "Good"}</span>
            </div>
          </div>

          {cert.remarks ? (
            <p className="mb-5 text-xs text-slate-700">
              <strong>Remarks:</strong> {cert.remarks}
            </p>
          ) : null}

          <div className="flex flex-wrap items-end justify-between gap-4 border-t border-slate-200 pt-4">
            <div className="flex items-center gap-3">
              <div
                className="h-24 w-24 shrink-0 overflow-hidden rounded border border-slate-200 bg-white p-1 [&>svg]:h-full [&>svg]:w-full"
                dangerouslySetInnerHTML={{ __html: data.qrSvg }}
              />
              <div className="space-y-1 text-[11px] text-slate-600">
                <p className="flex items-center gap-1 font-semibold text-emerald-700">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Scan QR to Verify Live
                </p>
                <p className="font-mono text-[10px]">
                  Token: {cert.verification_token}
                </p>
                <Link
                  href={`/verify/${cert.verification_token}`}
                  target="_blank"
                  className="inline-flex items-center gap-1 text-primary underline print:hidden"
                >
                  Open Public Verify Page
                  <ExternalLink className="h-3 w-3" />
                </Link>
              </div>
            </div>

            <div className="text-center">
              <div className="mb-1 h-8 w-44 border-b border-slate-400" />
              <p className="text-xs font-semibold text-slate-800">
                Principal / Authorized Signatory
              </p>
            </div>
          </div>
        </div>

        <DialogFooter className="print:hidden">
          <Button asChild variant="outline" size="sm">
            <a
              href={`/api/certificates/${cert.id}/pdf?download=1`}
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
            Print
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => onOpenChange(false)}
          >
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

