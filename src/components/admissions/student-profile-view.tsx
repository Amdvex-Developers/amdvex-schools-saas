"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import Link from "next/link";
import { TenantLink } from "@/components/tenant/tenant-link";
import {
  ArrowLeft,
  Download,
  ExternalLink,
  FileCheck2,
  History,
  Link2,
  Pencil,
  Plus,
  QrCode,
  ShieldAlert,
  Users,
} from "lucide-react";
import {
  CertificatePreviewDialog,
  IssueCertificateFormBody,
  type CertificatePrintableData,
} from "@/components/admissions/certificate-preview-dialog";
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
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  addLifecycleEventAction,
  linkStudentToFamilyByCnicAction,
  revokeCertificateAction,
  updateStudentAction,
  type AdmissionsActionState,
} from "@/lib/admissions/actions";
import type { StudentProfileData } from "@/lib/admissions/queries";
import {
  buildCertificateVerificationUrl,
  CERTIFICATE_TYPE_LABELS,
  LIFECYCLE_EVENT_LABELS,
  STUDENT_STATUS_LABELS,
} from "@/lib/admissions/schemas";
import {
  formatPkPhoneDisplay,
  normalizeCnic,
  SHIFT_LABELS,
} from "@/lib/pk-format";
import { usePreservedAction } from "@/lib/use-preserved-action";
import type { ShiftType, StudentCertificate, Tenant } from "@/types/database";

const INITIAL_STATE: AdmissionsActionState = {};

function EditStudentFormBody({
  slug,
  data,
  shiftsEnabled,
  onCancel,
  onSucceeded,
}: {
  slug: string;
  data: StudentProfileData;
  shiftsEnabled: ShiftType[];
  onCancel: () => void;
  onSucceeded: () => void;
}) {
  const { student } = data;
  const [classId, setClassId] = useState(student.class_id);
  const [sectionId, setSectionId] = useState(student.section_id ?? "");
  const [bFormNo, setBFormNo] = useState(student.b_form_no ?? "");

  const classSections = useMemo(
    () => data.sections.filter((s) => s.class_id === classId),
    [data.sections, classId]
  );

  const boundAction = updateStudentAction.bind(null, slug);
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

  const availableShifts: ShiftType[] =
    shiftsEnabled.length > 0 ? shiftsEnabled : ["morning"];

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="space-y-4">
      <SchoolActionFeedback state={state} />
      <input type="hidden" name="studentId" value={student.id} />

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="edit-fullName">Student Full Name</Label>
          <Input
            id="edit-fullName"
            name="fullName"
            defaultValue={student.full_name}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="edit-dob">Date of Birth</Label>
          <Input
            id="edit-dob"
            name="dateOfBirth"
            type="date"
            defaultValue={student.date_of_birth}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="edit-gender">Gender</Label>
          <Select id="edit-gender" name="gender" defaultValue={student.gender}>
            <option value="male">Male</option>
            <option value="female">Female</option>
            <option value="other">Other</option>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="edit-classId">Class</Label>
          <Select
            id="edit-classId"
            name="classId"
            value={classId}
            onChange={(e) => {
              setClassId(e.target.value);
              setSectionId("");
            }}
          >
            {data.classes.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.name}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="edit-sectionId">Section</Label>
          <Select
            id="edit-sectionId"
            name="sectionId"
            value={sectionId}
            onChange={(e) => setSectionId(e.target.value)}
          >
            <option value="">Unassigned</option>
            {classSections.map((sec) => (
              <option key={sec.id} value={sec.id}>
                Section {sec.name} ({SHIFT_LABELS[sec.shift]})
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="edit-shift">Shift</Label>
          <Select id="edit-shift" name="shift" defaultValue={student.shift}>
            {availableShifts.map((sh) => (
              <option key={sh} value={sh}>
                {SHIFT_LABELS[sh]}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="edit-status">Enrollment Status</Label>
          <Select id="edit-status" name="status" defaultValue={student.status}>
            <option value="active">Active</option>
            <option value="promoted">Promoted</option>
            <option value="graduated">Graduated</option>
            <option value="left">Left (SLC)</option>
            <option value="expelled">Expelled</option>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="edit-year">Academic Year</Label>
          <Select
            id="edit-year"
            name="academicYearId"
            defaultValue={student.academic_year_id ?? ""}
          >
            <option value="">None</option>
            {data.years.map((yr) => (
              <option key={yr.id} value={yr.id}>
                {yr.name}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="edit-rollNo">Roll No.</Label>
          <Input
            id="edit-rollNo"
            name="rollNo"
            defaultValue={student.roll_no ?? ""}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="edit-bform">B-Form</Label>
          <Input
            id="edit-bform"
            name="bFormNo"
            value={bFormNo}
            onChange={(e) => setBFormNo(normalizeCnic(e.target.value))}
            maxLength={15}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="edit-blood">Blood Group</Label>
          <Input
            id="edit-blood"
            name="bloodGroup"
            defaultValue={student.blood_group ?? ""}
          />
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="edit-address">Address</Label>
          <Input
            id="edit-address"
            name="address"
            defaultValue={student.address ?? ""}
          />
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="edit-medical">Medical Notes</Label>
          <Textarea
            id="edit-medical"
            name="medicalNotes"
            rows={2}
            defaultValue={student.medical_notes ?? ""}
          />
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : "Save Student"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function LinkFamilyFormBody({
  slug,
  studentId,
  onCancel,
  onSucceeded,
}: {
  slug: string;
  studentId: string;
  onCancel: () => void;
  onSucceeded: () => void;
}) {
  const [cnic, setCnic] = useState("");
  const boundAction = linkStudentToFamilyByCnicAction.bind(null, slug);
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
      <input type="hidden" name="studentId" value={studentId} />

      <div className="space-y-1.5">
        <Label htmlFor="link-cnic">Target Household Father CNIC</Label>
        <Input
          id="link-cnic"
          name="fatherCnic"
          value={cnic}
          onChange={(e) => setCnic(normalizeCnic(e.target.value))}
          placeholder="35202-1234567-1"
          maxLength={15}
          required
        />
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Linking..." : "Link Sibling Household"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function LifecycleEventFormBody({
  slug,
  studentId,
  onCancel,
  onSucceeded,
}: {
  slug: string;
  studentId: string;
  onCancel: () => void;
  onSucceeded: () => void;
}) {
  const boundAction = addLifecycleEventAction.bind(null, slug);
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
      <input type="hidden" name="studentId" value={studentId} />

      <div className="space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="ev-type">Event Type</Label>
          <Select id="ev-type" name="eventType" defaultValue="warning">
            <option value="warning">Conduct / Attendance Warning</option>
            <option value="transferred">Section / Class Note</option>
            <option value="left">Left School</option>
            <option value="promoted">Promotion / Academic Note</option>
            <option value="admitted">Admission Remark</option>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ev-desc">Description</Label>
          <Textarea
            id="ev-desc"
            name="description"
            rows={3}
            placeholder="Describe disciplinary note, transfer update, or parent conference outcome..."
            required
          />
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
          <input
            type="checkbox"
            name="markStudentLeft"
            className="h-4 w-4 rounded border-border accent-primary"
          />
          Update student status to &ldquo;Left (SLC)&rdquo;
        </label>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Recording..." : "Save Event"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function StudentProfileView({
  slug,
  tenant,
  data,
  qrSvgByCertId,
}: {
  slug: string;
  tenant: Tenant;
  data: StudentProfileData;
  qrSvgByCertId: Record<string, string>;
}) {
  const { student, siblings, events, certificates } = data;

  const [editOpen, setEditOpen] = useState(false);
  const [editSession, setEditSession] = useState(0);

  const [linkOpen, setLinkOpen] = useState(false);
  const [linkSession, setLinkSession] = useState(0);

  const [eventOpen, setEventOpen] = useState(false);
  const [eventSession, setEventSession] = useState(0);

  const [certOpen, setCertOpen] = useState(false);
  const [certSession, setCertSession] = useState(0);

  const [previewCert, setPreviewCert] = useState<StudentCertificate | null>(
    null
  );
  const [actionState, setActionState] = useState<AdmissionsActionState>({});
  const [revokingId, setRevokingId] = useState<string | null>(null);

  useLayoutEffect(() => {
    return () => {
      setEditOpen(false);
      setLinkOpen(false);
      setEventOpen(false);
      setCertOpen(false);
      setPreviewCert(null);
    };
  }, []);

  const closeEdit = useCallback(() => setEditOpen(false), []);
  const closeLink = useCallback(() => setLinkOpen(false), []);
  const closeEvent = useCallback(() => setEventOpen(false), []);
  const closeCert = useCallback(() => setCertOpen(false), []);

  const previewData: CertificatePrintableData | null = useMemo(() => {
    if (!previewCert) return null;
    return {
      cert: previewCert,
      studentName: student.full_name,
      admissionNo: student.admission_no,
      dateOfBirth: student.date_of_birth,
      admissionDate: student.admission_date,
      bFormNo: student.b_form_no,
      fatherName: student.family?.father_name ?? "—",
      fatherCnic: student.family?.father_cnic ?? "—",
      qrSvg: qrSvgByCertId[previewCert.id] ?? "",
      verificationUrl: buildCertificateVerificationUrl(
        previewCert.verification_token,
        data.rootDomain,
        data.protocol
      ),
      tenant,
    };
  }, [previewCert, student, qrSvgByCertId, data.rootDomain, data.protocol, tenant]);

  async function handleRevoke(certId: string) {
    setRevokingId(certId);
    const res = await revokeCertificateAction(slug, certId);
    setActionState(res);
    setRevokingId(null);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm">
            <TenantLink href="/admin/students">
              <ArrowLeft className="h-4 w-4" />
              All Students
            </TenantLink>
          </Button>
          <Badge variant="outline" className="font-mono">
            {student.admission_no}
          </Badge>
          <Badge
            variant={
              student.status === "active"
                ? "success"
                : student.status === "left" || student.status === "expelled"
                  ? "warning"
                  : "outline"
            }
          >
            {STUDENT_STATUS_LABELS[student.status]}
          </Badge>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setEditOpen(true);
              setEditSession((s) => s + 1);
            }}
          >
            <Pencil className="h-4 w-4" />
            Edit Student
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setCertOpen(true);
              setCertSession((s) => s + 1);
            }}
          >
            <QrCode className="h-4 w-4" />
            Issue QR Certificate
          </Button>
        </div>
      </div>

      <SchoolActionFeedback state={actionState} />

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Student Academic Card */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-lg">{student.full_name}</CardTitle>
            <CardDescription className="text-xs">
              Enrolled on {student.admission_date} •{" "}
              {student.classRow?.name ?? "Class"}
              {student.sectionRow ? ` — Section ${student.sectionRow.name}` : ""}{" "}
              ({SHIFT_LABELS[student.shift]})
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <p className="text-xs text-muted-foreground">Date of Birth</p>
              <p className="font-medium">{student.date_of_birth}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Gender</p>
              <p className="font-medium capitalize">{student.gender}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">NADRA B-Form</p>
              <p className="font-mono">{student.b_form_no || "—"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Academic Year</p>
              <p className="font-medium">
                {student.academicYearRow?.name || "—"}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Roll Number</p>
              <p className="font-mono">{student.roll_no || "—"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Blood Group</p>
              <p className="font-medium">{student.blood_group || "—"}</p>
            </div>
            <div className="sm:col-span-2">
              <p className="text-xs text-muted-foreground">Address</p>
              <p className="font-medium">{student.address || "—"}</p>
            </div>
            {student.medical_notes ? (
              <div className="sm:col-span-2">
                <p className="text-xs text-muted-foreground">Medical Notes</p>
                <p className="text-xs">{student.medical_notes}</p>
              </div>
            ) : null}
          </CardContent>
        </Card>

        {/* Household & Kinship Card */}
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Users className="h-4 w-4 text-primary" />
                Household & Siblings
              </CardTitle>
              <CardDescription className="font-mono text-xs">
                {student.family?.family_code ?? "—"} • Sibling #
                {student.sibling_order}
              </CardDescription>
            </div>

            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setLinkOpen(true);
                setLinkSession((s) => s + 1);
              }}
            >
              <Link2 className="h-3.5 w-3.5" />
              Re-Link CNIC
            </Button>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div>
              <p className="text-xs text-muted-foreground">Father</p>
              <p className="font-medium">
                {student.family?.father_name ?? "—"}
              </p>
              <p className="font-mono text-xs text-muted-foreground">
                {student.family?.father_cnic ?? "—"}
              </p>
              <p className="text-xs text-muted-foreground">
                {student.family
                  ? formatPkPhoneDisplay(student.family.father_phone)
                  : "—"}
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <Badge variant="success">
                {student.family?.sibling_discount_percent ?? 0}% Sibling Discount
              </Badge>
              <Badge
                variant={
                  student.family?.parent_user_id ? "default" : "secondary"
                }
              >
                {student.family?.parent_user_id
                  ? "Parent Login Active"
                  : "No Parent Login"}
              </Badge>
            </div>

            <div className="border-t border-border pt-3">
              <p className="mb-1.5 text-xs font-medium text-muted-foreground">
                Other Linked Siblings ({siblings.length})
              </p>
              {siblings.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No other siblings in this household yet.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {siblings.map((sib) => (
                    <TenantLink
                      key={sib.id}
                      href={`/admin/students/${sib.id}`}
                      className="flex items-center justify-between rounded-lg border border-border px-2.5 py-1.5 text-xs hover:border-primary"
                    >
                      <span className="font-medium">
                        #{sib.sibling_order} {sib.full_name}
                      </span>
                      <span className="text-muted-foreground">
                        {sib.classRow?.name ?? "Class"}
                      </span>
                    </TenantLink>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Certificates + Lifecycle History */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <FileCheck2 className="h-4 w-4 text-primary" />
                Issued QR Certificates ({certificates.length})
              </CardTitle>
              <CardDescription className="text-xs">
                SLC, Character & Bonafide letters issued to this student.
              </CardDescription>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setCertOpen(true);
                setCertSession((s) => s + 1);
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              Issue New
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {certificates.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No certificates issued yet.
              </p>
            ) : (
              certificates.map((cert) => (
                <div
                  key={cert.id}
                  className="flex flex-col gap-2 rounded-lg border border-border p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold">
                      {cert.certificate_no}
                    </span>
                    <Badge
                      variant={cert.revoked_at ? "destructive" : "success"}
                    >
                      {cert.revoked_at ? "Revoked" : "Authentic QR"}
                    </Badge>
                  </div>
                  <p className="font-medium text-foreground">
                    {CERTIFICATE_TYPE_LABELS[cert.certificate_type]} • Issued{" "}
                    {cert.issue_date}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setPreviewCert(cert)}
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      Preview & Print
                    </Button>
                    <Button asChild size="sm" variant="outline">
                      <a
                        href={`/api/certificates/${cert.id}/pdf?download=1`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Download className="h-3.5 w-3.5" />
                        PDF
                      </a>
                    </Button>
                    <Button asChild size="sm" variant="ghost">
                      <Link
                        href={`/verify/${cert.verification_token}`}
                        target="_blank"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Verify
                      </Link>
                    </Button>
                    {!cert.revoked_at ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        disabled={revokingId === cert.id}
                        onClick={() => handleRevoke(cert.id)}
                      >
                        <ShieldAlert className="h-3.5 w-3.5" />
                        {revokingId === cert.id ? "Revoking..." : "Revoke"}
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <History className="h-4 w-4 text-primary" />
                Lifecycle Timeline ({events.length})
              </CardTitle>
              <CardDescription className="text-xs">
                Chronological history of admission, promotions, warnings, and
                certificates.
              </CardDescription>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setEventOpen(true);
                setEventSession((s) => s + 1);
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              Log Event
            </Button>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {events.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No lifecycle events recorded yet.
              </p>
            ) : (
              events.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-lg border border-border px-3 py-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="outline">
                      {LIFECYCLE_EVENT_LABELS[ev.event_type]}
                    </Badge>
                    <span className="text-muted-foreground">
                      {ev.occurred_at.slice(0, 10)}
                    </span>
                  </div>
                  <p className="mt-1 text-foreground">{ev.description}</p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Dialogs */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Edit Student — {student.admission_no}</DialogTitle>
            <DialogDescription>
              Update enrollment particulars, class/section assignment, or active
              status.
            </DialogDescription>
          </DialogHeader>
          <EditStudentFormBody
            key={editSession}
            slug={slug}
            data={data}
            shiftsEnabled={tenant.shifts_enabled}
            onCancel={closeEdit}
            onSucceeded={closeEdit}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={linkOpen} onOpenChange={setLinkOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Link Student to Household by CNIC</DialogTitle>
            <DialogDescription>
              Move {student.full_name} to another existing household in{" "}
              {tenant.name} by entering Father CNIC.
            </DialogDescription>
          </DialogHeader>
          <LinkFamilyFormBody
            key={linkSession}
            slug={slug}
            studentId={student.id}
            onCancel={closeLink}
            onSucceeded={closeLink}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={eventOpen} onOpenChange={setEventOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Log Lifecycle Event</DialogTitle>
            <DialogDescription>
              Record disciplinary, transfer, or departure history for{" "}
              {student.full_name}.
            </DialogDescription>
          </DialogHeader>
          <LifecycleEventFormBody
            key={eventSession}
            slug={slug}
            studentId={student.id}
            onCancel={closeEvent}
            onSucceeded={closeEvent}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={certOpen} onOpenChange={setCertOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Issue QR Certificate — {student.full_name}</DialogTitle>
            <DialogDescription>
              Issues an SLC, Character Certificate, or Bonafide Letter with a
              public QR verification token.
            </DialogDescription>
          </DialogHeader>
          <IssueCertificateFormBody
            key={certSession}
            slug={slug}
            students={[student]}
            fixedStudentId={student.id}
            classes={data.classes}
            onCancel={closeCert}
            onSucceeded={closeCert}
          />
        </DialogContent>
      </Dialog>

      <CertificatePreviewDialog
        data={previewData}
        open={Boolean(previewCert)}
        onOpenChange={(next) => {
          if (!next) setPreviewCert(null);
        }}
      />
    </div>
  );
}

