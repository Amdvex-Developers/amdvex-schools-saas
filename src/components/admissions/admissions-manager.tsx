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
  ClipboardCheck,
  GraduationCap,
  Search,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { AdmitStudentFormFields } from "@/components/admissions/admit-student-form-fields";
import { SchoolActionFeedback } from "@/components/school-admin/action-feedback";
import { Alert } from "@/components/ui/alert";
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
import { Textarea } from "@/components/ui/textarea";
import {
  convertInquiryToStudentAction,
  createInquiryAction,
  recordEntryTestAction,
  type AdmissionsActionState,
} from "@/lib/admissions/actions";
import type { AdmissionsPageData } from "@/lib/admissions/queries";
import {
  findMatchingFamily,
  INQUIRY_STATUS_LABELS,
} from "@/lib/admissions/schemas";
import {
  formatPkPhoneDisplay,
  normalizeCnic,
  SHIFT_LABELS,
} from "@/lib/pk-format";
import { usePreservedAction } from "@/lib/use-preserved-action";
import type {
  AdmissionInquiry,
  InquiryStatus,
  ShiftType,
} from "@/types/database";

const INITIAL_STATE: AdmissionsActionState = {};

const INQUIRY_BADGE_VARIANT: Record<
  InquiryStatus,
  "default" | "secondary" | "outline" | "success" | "warning" | "destructive"
> = {
  new: "outline",
  entry_test_scheduled: "warning",
  entry_test_passed: "success",
  entry_test_failed: "destructive",
  converted: "default",
  rejected: "secondary",
};

function CreateInquiryFormBody({
  slug,
  data,
  shiftsEnabled,
  onCancel,
  onSucceeded,
}: {
  slug: string;
  data: AdmissionsPageData;
  shiftsEnabled: ShiftType[];
  onCancel: () => void;
  onSucceeded: () => void;
}) {
  const [fatherCnic, setFatherCnic] = useState("");
  const [fatherPhone, setFatherPhone] = useState("");
  const boundAction = createInquiryAction.bind(null, slug);
  const { formRef, state, pending, handleSubmit } = usePreservedAction(
    boundAction,
    INITIAL_STATE
  );

  const matched = useMemo(() => {
    const m = findMatchingFamily(data.families, fatherCnic, fatherPhone);
    return m ? data.families.find((f) => f.id === m.id) ?? null : null;
  }, [data.families, fatherCnic, fatherPhone]);

  useEffect(() => {
    if (state.success) {
      formRef.current?.reset();
      const timer = setTimeout(onSucceeded, 650);
      return () => clearTimeout(timer);
    }
  }, [state.success, formRef, onSucceeded]);

  const availableShifts: ShiftType[] =
    shiftsEnabled.length > 0 ? shiftsEnabled : ["morning"];

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="space-y-4">
      <SchoolActionFeedback state={state} />

      {matched ? (
        <Alert variant="info" className="text-xs">
          <Users className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <div>
            <strong>Existing Household Detected:</strong> {matched.family_code}{" "}
            ({matched.father_name} — {matched.students.length} enrolled child
            {matched.students.length === 1 ? "" : "ren"}). Converting this
            inquiry will automatically link the sibling.
          </div>
        </Alert>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="inq-studentName">Applicant Student Name</Label>
          <Input
            id="inq-studentName"
            name="studentName"
            placeholder="e.g. Hamza Raza"
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="inq-fatherName">Father / Guardian Name</Label>
          <Input
            id="inq-fatherName"
            name="fatherName"
            placeholder="e.g. Raza Ali Khan"
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="inq-fatherPhone">Father Mobile</Label>
          <Input
            id="inq-fatherPhone"
            name="fatherPhone"
            value={fatherPhone}
            onChange={(e) => setFatherPhone(e.target.value)}
            placeholder="0300-1234567"
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="inq-fatherCnic">Father CNIC (Recommended)</Label>
          <Input
            id="inq-fatherCnic"
            name="fatherCnic"
            value={fatherCnic}
            onChange={(e) => setFatherCnic(normalizeCnic(e.target.value))}
            placeholder="35202-1234567-1"
            maxLength={15}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="inq-class">Desired Class</Label>
          <Select id="inq-class" name="desiredClassId" defaultValue="">
            <option value="">Undecided / General</option>
            {data.classes.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.name}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="inq-shift">Preferred Shift</Label>
          <Select
            id="inq-shift"
            name="preferredShift"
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
          <Label htmlFor="inq-dob">Date of Birth (Optional)</Label>
          <Input id="inq-dob" name="dateOfBirth" type="date" />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="inq-gender">Gender (Optional)</Label>
          <Select id="inq-gender" name="gender" defaultValue="">
            <option value="">Not specified</option>
            <option value="male">Male</option>
            <option value="female">Female</option>
            <option value="other">Other</option>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="inq-prevSchool">Previous School (Optional)</Label>
          <Input
            id="inq-prevSchool"
            name="previousSchool"
            placeholder="e.g. City Grammar School"
          />
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="inq-testDate">
            Schedule Entry Test Date & Time (Optional)
          </Label>
          <Input id="inq-testDate" name="entryTestDate" type="datetime-local" />
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="inq-remarks">Notes / Remarks</Label>
          <Textarea
            id="inq-remarks"
            name="entryTestRemarks"
            rows={2}
            placeholder="Walk-in visit notes or documents checklist..."
          />
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : "Log Inquiry"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function EntryTestFormBody({
  slug,
  inquiry,
  onCancel,
  onSucceeded,
}: {
  slug: string;
  inquiry: AdmissionInquiry;
  onCancel: () => void;
  onSucceeded: () => void;
}) {
  const boundAction = recordEntryTestAction.bind(null, slug);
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

  const localTestDate = inquiry.entry_test_date
    ? inquiry.entry_test_date.slice(0, 16)
    : "";

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="space-y-4">
      <SchoolActionFeedback state={state} />
      <input type="hidden" name="inquiryId" value={inquiry.id} />

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="test-status">Evaluation Status</Label>
          <Select
            id="test-status"
            name="status"
            defaultValue={
              inquiry.status === "converted" ? "entry_test_passed" : inquiry.status
            }
          >
            <option value="new">Walk-In / New</option>
            <option value="entry_test_scheduled">Entry Test Scheduled</option>
            <option value="entry_test_passed">Entry Test Passed</option>
            <option value="entry_test_failed">Entry Test Failed</option>
            <option value="rejected">Closed / Rejected</option>
          </Select>
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="test-date">Entry Test Date & Time</Label>
          <Input
            id="test-date"
            name="entryTestDate"
            type="datetime-local"
            defaultValue={localTestDate}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="test-obtained">Obtained Marks</Label>
          <Input
            id="test-obtained"
            name="obtainedMarks"
            type="number"
            min={0}
            step="0.5"
            defaultValue={inquiry.entry_test_obtained_marks ?? ""}
            placeholder="e.g. 42"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="test-total">Total Marks</Label>
          <Input
            id="test-total"
            name="totalMarks"
            type="number"
            min={1}
            step="0.5"
            defaultValue={inquiry.entry_test_total_marks ?? 50}
            placeholder="e.g. 50"
          />
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="test-remarks">Examiner Remarks</Label>
          <Textarea
            id="test-remarks"
            name="remarks"
            rows={2}
            defaultValue={inquiry.entry_test_remarks ?? ""}
            placeholder="Strong mathematics & English reading..."
          />
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Updating..." : "Save Test Record"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function ConvertInquiryFormBody({
  slug,
  schoolCity,
  shiftsEnabled,
  data,
  inquiry,
  onCancel,
  onSucceeded,
}: {
  slug: string;
  schoolCity: string;
  shiftsEnabled: ShiftType[];
  data: AdmissionsPageData;
  inquiry: AdmissionInquiry;
  onCancel: () => void;
  onSucceeded: () => void;
}) {
  const boundAction = convertInquiryToStudentAction.bind(null, slug);
  const { formRef, state, pending, handleSubmit } = usePreservedAction(
    boundAction,
    INITIAL_STATE
  );

  useEffect(() => {
    if (state.success) {
      const timer = setTimeout(onSucceeded, 750);
      return () => clearTimeout(timer);
    }
  }, [state.success, onSucceeded]);

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="space-y-4">
      <SchoolActionFeedback state={state} />
      <input type="hidden" name="inquiryId" value={inquiry.id} />

      <AdmitStudentFormFields
        idPrefix={`conv-${inquiry.id}`}
        families={data.families}
        classes={data.classes}
        sections={data.sections}
        years={data.years}
        shiftsEnabled={shiftsEnabled}
        schoolCity={schoolCity}
        serviceRoleConfigured={data.serviceRoleConfigured}
        defaults={{
          studentName: inquiry.student_name,
          dateOfBirth: inquiry.date_of_birth ?? undefined,
          gender: inquiry.gender,
          classId: inquiry.desired_class_id,
          shift: inquiry.preferred_shift,
          fatherName: inquiry.father_name,
          fatherCnic: inquiry.father_cnic,
          fatherPhone: inquiry.father_phone,
        }}
      />

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={
            pending || !data.canAdmitMoreStudents || data.classes.length === 0
          }
        >
          {pending ? "Admitting..." : "Confirm 1-Click Admission"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function AdmissionsManager({
  slug,
  schoolCity,
  shiftsEnabled,
  data,
}: {
  slug: string;
  schoolCity: string;
  shiftsEnabled: ShiftType[];
  data: AdmissionsPageData;
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const [newOpen, setNewOpen] = useState(false);
  const [newSession, setNewSession] = useState(0);

  const [testInquiry, setTestInquiry] = useState<AdmissionInquiry | null>(null);
  const [testSession, setTestSession] = useState(0);

  const [convertInquiry, setConvertInquiry] =
    useState<AdmissionInquiry | null>(null);
  const [convertSession, setConvertSession] = useState(0);

  useLayoutEffect(() => {
    return () => {
      setNewOpen(false);
      setTestInquiry(null);
      setConvertInquiry(null);
    };
  }, []);

  const closeNew = useCallback(() => setNewOpen(false), []);
  const closeTest = useCallback(() => setTestInquiry(null), []);
  const closeConvert = useCallback(() => setConvertInquiry(null), []);

  const classMap = useMemo(
    () => new Map(data.classes.map((c) => [c.id, c.name])),
    [data.classes]
  );

  const filteredInquiries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.inquiries.filter((inq) => {
      if (statusFilter !== "all" && inq.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        inq.student_name.toLowerCase().includes(q) ||
        inq.father_name.toLowerCase().includes(q) ||
        inq.inquiry_no.toLowerCase().includes(q) ||
        inq.father_phone.toLowerCase().includes(q) ||
        (inq.father_cnic?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [data.inquiries, search, statusFilter]);

  const counts = useMemo(() => {
    return {
      total: data.inquiries.length,
      passed: data.inquiries.filter((i) => i.status === "entry_test_passed")
        .length,
      scheduled: data.inquiries.filter(
        (i) => i.status === "entry_test_scheduled"
      ).length,
      converted: data.inquiries.filter((i) => i.status === "converted").length,
    };
  }, [data.inquiries]);

  return (
    <div className="space-y-6">
      {!data.canAdmitMoreStudents ? (
        <Alert variant="warning">
          <GraduationCap className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="text-xs">
            <strong>Student Quota Reached:</strong>{" "}
            {data.activeStudentCount} / {data.maxStudentsLimit} active students
            are currently enrolled. Ask your Platform Super Admin to expand your
            plan limit before converting more inquiries.
          </div>
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">
              Active Students Quota
            </CardDescription>
            <CardTitle className="text-2xl">
              {data.activeStudentCount}
              <span className="text-sm font-normal text-muted-foreground">
                {" "}
                / {data.maxStudentsLimit ?? "Unlimited"}
              </span>
            </CardTitle>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">
              Walk-In Inquiries
            </CardDescription>
            <CardTitle className="text-2xl">{counts.total}</CardTitle>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">
              Scheduled / Passed Tests
            </CardDescription>
            <CardTitle className="text-2xl">
              {counts.scheduled}{" "}
              <span className="text-sm font-normal text-emerald-700">
                ({counts.passed} passed)
              </span>
            </CardTitle>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">
              Converted Admissions
            </CardDescription>
            <CardTitle className="text-2xl">{counts.converted}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <ClipboardCheck className="h-4 w-4 text-primary" />
              Walk-In Inquiries & Entry Test Pipeline
            </CardTitle>
            <CardDescription className="text-xs">
              Log prospective students, record entry test scores, detect
              existing CNIC/phone siblings, and admit in one click.
            </CardDescription>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <TenantLink href="/admin/students">Students & Kinship</TenantLink>
            </Button>

            <Dialog
              open={newOpen}
              onOpenChange={(next) => {
                setNewOpen(next);
                if (next) setNewSession((s) => s + 1);
              }}
            >
              <DialogTrigger asChild>
                <Button size="sm">
                  <UserPlus className="h-4 w-4" />
                  New Walk-In Inquiry
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-2xl">
                <DialogHeader>
                  <DialogTitle>Log Admission Inquiry</DialogTitle>
                  <DialogDescription>
                    Record parent contact details and schedule an optional entry
                    test. Existing Father CNIC or Mobile automatically flags
                    sibling kinship.
                  </DialogDescription>
                </DialogHeader>
                <CreateInquiryFormBody
                  key={newSession}
                  slug={slug}
                  data={data}
                  shiftsEnabled={shiftsEnabled}
                  onCancel={closeNew}
                  onSucceeded={closeNew}
                />
              </DialogContent>
            </Dialog>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search student, father name, INQ code, mobile, or CNIC..."
                className="pl-9"
              />
            </div>

            <Select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="sm:w-56"
            >
              <option value="all">All Statuses</option>
              <option value="new">Walk-In / New</option>
              <option value="entry_test_scheduled">Entry Test Scheduled</option>
              <option value="entry_test_passed">Test Passed</option>
              <option value="entry_test_failed">Test Failed</option>
              <option value="converted">Admitted / Converted</option>
              <option value="rejected">Closed / Rejected</option>
            </Select>
          </div>

          {filteredInquiries.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              No admission inquiries match your current filter. Click{" "}
              <strong>New Walk-In Inquiry</strong> to add one.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Inquiry</TableHead>
                  <TableHead>Applicant & Family</TableHead>
                  <TableHead>Target Class</TableHead>
                  <TableHead>Entry Test</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredInquiries.map((inq) => {
                  const sibMatch = findMatchingFamily(
                    data.families,
                    inq.father_cnic,
                    inq.father_phone
                  );
                  return (
                    <TableRow key={inq.id}>
                      <TableCell className="font-mono text-xs">
                        {inq.inquiry_no}
                      </TableCell>
                      <TableCell>
                        <div className="font-medium">{inq.student_name}</div>
                        <div className="text-xs text-muted-foreground">
                          S/O {inq.father_name} •{" "}
                          {formatPkPhoneDisplay(inq.father_phone)}
                        </div>
                        {sibMatch ? (
                          <span className="mt-0.5 inline-flex items-center gap-1 rounded bg-teal-50 px-1.5 py-0.5 text-[11px] font-medium text-teal-800">
                            <Users className="h-3 w-3" />
                            Sibling Kinship Match
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-xs">
                        <div>
                          {inq.desired_class_id
                            ? classMap.get(inq.desired_class_id) ?? "—"
                            : "Undecided"}
                        </div>
                        <div className="text-muted-foreground">
                          {SHIFT_LABELS[inq.preferred_shift]}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs">
                        {inq.entry_test_obtained_marks !== null &&
                        inq.entry_test_total_marks !== null ? (
                          <span className="font-semibold text-foreground">
                            {inq.entry_test_obtained_marks} /{" "}
                            {inq.entry_test_total_marks}
                          </span>
                        ) : inq.entry_test_date ? (
                          <span className="text-muted-foreground">
                            {inq.entry_test_date.slice(0, 10)}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant={INQUIRY_BADGE_VARIANT[inq.status]}>
                          {INQUIRY_STATUS_LABELS[inq.status]}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {inq.status === "converted" &&
                        inq.converted_student_id ? (
                          <Button asChild size="sm" variant="outline">
                            <TenantLink
                              href={`/admin/students/${inq.converted_student_id}`}
                            >
                              View Student
                            </TenantLink>
                          </Button>
                        ) : (
                          <div className="flex justify-end gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setTestInquiry(inq);
                                setTestSession((s) => s + 1);
                              }}
                            >
                              Test Score
                            </Button>
                            <Button
                              size="sm"
                              disabled={!data.canAdmitMoreStudents}
                              onClick={() => {
                                setConvertInquiry(inq);
                                setConvertSession((s) => s + 1);
                              }}
                            >
                              <UserCheck className="h-3.5 w-3.5" />
                              1-Click Admit
                            </Button>
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Entry Test Score Dialog */}
      <Dialog
        open={Boolean(testInquiry)}
        onOpenChange={(next) => {
          if (!next) setTestInquiry(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Entry Test & Status — {testInquiry?.inquiry_no}
            </DialogTitle>
            <DialogDescription>
              Record test schedule, obtained marks, and pass/fail status for{" "}
              {testInquiry?.student_name}.
            </DialogDescription>
          </DialogHeader>
          {testInquiry ? (
            <EntryTestFormBody
              key={`${testInquiry.id}-${testSession}`}
              slug={slug}
              inquiry={testInquiry}
              onCancel={closeTest}
              onSucceeded={closeTest}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      {/* 1-Click Admit / Convert Inquiry Dialog */}
      <Dialog
        open={Boolean(convertInquiry)}
        onOpenChange={(next) => {
          if (!next) setConvertInquiry(null);
        }}
      >
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>
              1-Click Admission Conversion — {convertInquiry?.inquiry_no}
            </DialogTitle>
            <DialogDescription>
              Assign class/section, confirm Father CNIC for sibling linking, and
              admit {convertInquiry?.student_name}.
            </DialogDescription>
          </DialogHeader>
          {convertInquiry ? (
            <ConvertInquiryFormBody
              key={`${convertInquiry.id}-${convertSession}`}
              slug={slug}
              schoolCity={schoolCity}
              shiftsEnabled={shiftsEnabled}
              data={data}
              inquiry={convertInquiry}
              onCancel={closeConvert}
              onSucceeded={closeConvert}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

