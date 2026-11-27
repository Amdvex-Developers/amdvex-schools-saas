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
  ArrowRight,
  ArrowUpCircle,
  Pencil,
  Search,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  admitStudentDirectAction,
  updateFamilyKinshipAction,
  type AdmissionsActionState,
} from "@/lib/admissions/actions";
import type {
  FamilySummaryWithSiblings,
  StudentsDirectoryData,
} from "@/lib/admissions/queries";
import { STUDENT_STATUS_LABELS } from "@/lib/admissions/schemas";
import { formatPkPhoneDisplay, SHIFT_LABELS } from "@/lib/pk-format";
import { usePreservedAction } from "@/lib/use-preserved-action";
import type { ShiftType, StudentStatus } from "@/types/database";

const INITIAL_STATE: AdmissionsActionState = {};

const STUDENT_STATUS_BADGE: Record<
  StudentStatus,
  "success" | "default" | "outline" | "warning" | "destructive"
> = {
  active: "success",
  promoted: "default",
  graduated: "outline",
  left: "warning",
  expelled: "destructive",
};

function DirectAdmitFormBody({
  slug,
  schoolCity,
  shiftsEnabled,
  data,
  onCancel,
  onSucceeded,
}: {
  slug: string;
  schoolCity: string;
  shiftsEnabled: ShiftType[];
  data: StudentsDirectoryData;
  onCancel: () => void;
  onSucceeded: () => void;
}) {
  const boundAction = admitStudentDirectAction.bind(null, slug);
  const { formRef, state, pending, handleSubmit } = usePreservedAction(
    boundAction,
    INITIAL_STATE
  );

  useEffect(() => {
    if (state.success) {
      formRef.current?.reset();
      const timer = setTimeout(onSucceeded, 750);
      return () => clearTimeout(timer);
    }
  }, [state.success, formRef, onSucceeded]);

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="space-y-4">
      <SchoolActionFeedback state={state} />

      <AdmitStudentFormFields
        idPrefix="direct-admit"
        families={data.families}
        classes={data.classes}
        sections={data.sections}
        years={data.years}
        shiftsEnabled={shiftsEnabled}
        schoolCity={schoolCity}
        serviceRoleConfigured={data.serviceRoleConfigured}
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
          {pending ? "Enrolling..." : "Admit Student"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function EditFamilyFormBody({
  slug,
  family,
  serviceRoleConfigured,
  onCancel,
  onSucceeded,
}: {
  slug: string;
  family: FamilySummaryWithSiblings;
  serviceRoleConfigured: boolean;
  onCancel: () => void;
  onSucceeded: () => void;
}) {
  const [createLogin, setCreateLogin] = useState(false);
  const boundAction = updateFamilyKinshipAction.bind(null, slug);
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
      <input type="hidden" name="familyId" value={family.id} />

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="fam-fatherName">Father Name</Label>
          <Input
            id="fam-fatherName"
            name="fatherName"
            defaultValue={family.father_name}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="fam-fatherPhone">Father Mobile</Label>
          <Input
            id="fam-fatherPhone"
            name="fatherPhone"
            defaultValue={family.father_phone}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="fam-discount">Sibling Fee Discount (%)</Label>
          <Input
            id="fam-discount"
            name="siblingDiscountPercent"
            type="number"
            min={0}
            max={100}
            step="0.5"
            defaultValue={family.sibling_discount_percent}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="fam-email">Household Email</Label>
          <Input
            id="fam-email"
            name="email"
            type="email"
            defaultValue={family.email ?? ""}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="fam-motherName">Mother Name</Label>
          <Input
            id="fam-motherName"
            name="motherName"
            defaultValue={family.mother_name ?? ""}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="fam-motherPhone">Mother Mobile</Label>
          <Input
            id="fam-motherPhone"
            name="motherPhone"
            defaultValue={family.mother_phone ?? ""}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="fam-guardianName">Guardian Name</Label>
          <Input
            id="fam-guardianName"
            name="guardianName"
            defaultValue={family.guardian_name ?? ""}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="fam-guardianPhone">Guardian Mobile</Label>
          <Input
            id="fam-guardianPhone"
            name="guardianPhone"
            defaultValue={family.guardian_phone ?? ""}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="fam-city">City</Label>
          <Input
            id="fam-city"
            name="city"
            defaultValue={family.city ?? ""}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="fam-address">Address</Label>
          <Input
            id="fam-address"
            name="address"
            defaultValue={family.address ?? ""}
          />
        </div>
      </div>

      <div className="rounded-lg bg-secondary/40 p-3 text-xs">
        {family.parent_user_id ? (
          <p className="font-medium text-emerald-700">
            Parent Portal account is linked to this household ({family.email || "user active"}).
          </p>
        ) : (
          <div className="space-y-2">
            <label className="flex cursor-pointer items-center gap-2 font-medium text-foreground">
              <input
                type="checkbox"
                name="createParentLogin"
                checked={createLogin}
                onChange={(e) => setCreateLogin(e.target.checked)}
                disabled={!serviceRoleConfigured}
                className="h-4 w-4 rounded border-border accent-primary"
              />
              Provision Parent Portal Login for this Household
            </label>
            {createLogin ? (
              <div className="grid gap-2 pt-1 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="fam-parentEmail">Parent Login Email</Label>
                  <Input
                    id="fam-parentEmail"
                    name="parentEmail"
                    type="email"
                    defaultValue={family.email ?? ""}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="fam-parentPassword">Initial Password</Label>
                  <Input
                    id="fam-parentPassword"
                    name="parentPassword"
                    type="password"
                    minLength={8}
                    required
                  />
                </div>
              </div>
            ) : null}
          </div>
        )}
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : "Save Household"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function StudentsKinshipManager({
  slug,
  schoolCity,
  shiftsEnabled,
  data,
}: {
  slug: string;
  schoolCity: string;
  shiftsEnabled: ShiftType[];
  data: StudentsDirectoryData;
}) {
  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const [shiftFilter, setShiftFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const [admitOpen, setAdmitOpen] = useState(false);
  const [admitSession, setAdmitSession] = useState(0);

  const [editingFamily, setEditingFamily] =
    useState<FamilySummaryWithSiblings | null>(null);
  const [familySession, setFamilySession] = useState(0);

  useLayoutEffect(() => {
    return () => {
      setAdmitOpen(false);
      setEditingFamily(null);
    };
  }, []);

  const closeAdmit = useCallback(() => setAdmitOpen(false), []);
  const closeFamily = useCallback(() => setEditingFamily(null), []);

  const classMap = useMemo(
    () => new Map(data.classes.map((c) => [c.id, c.name])),
    [data.classes]
  );

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.students.filter((st) => {
      if (classFilter !== "all" && st.class_id !== classFilter) return false;
      if (shiftFilter !== "all" && st.shift !== shiftFilter) return false;
      if (statusFilter !== "all" && st.status !== statusFilter) return false;
      if (!q) return true;
      return (
        st.full_name.toLowerCase().includes(q) ||
        st.admission_no.toLowerCase().includes(q) ||
        (st.family?.father_name.toLowerCase().includes(q) ?? false) ||
        (st.family?.father_cnic.toLowerCase().includes(q) ?? false) ||
        (st.family?.family_code.toLowerCase().includes(q) ?? false)
      );
    });
  }, [data.students, search, classFilter, shiftFilter, statusFilter]);

  const filteredFamilies = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return data.families;
    return data.families.filter(
      (f) =>
        f.father_name.toLowerCase().includes(q) ||
        f.father_cnic.toLowerCase().includes(q) ||
        f.family_code.toLowerCase().includes(q) ||
        f.father_phone.toLowerCase().includes(q) ||
        f.students.some((s) => s.full_name.toLowerCase().includes(q))
    );
  }, [data.families, search]);

  return (
    <div className="space-y-6">
      {!data.canAdmitMoreStudents ? (
        <Alert variant="warning" className="text-xs">
          <strong>Enrollment Quota Full:</strong> {data.activeStudentCount} /{" "}
          {data.maxStudentsLimit} active students enrolled. Upgrade plan limit
          via Super Admin before admitting more students.
        </Alert>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative min-w-[260px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search student, ADM code, Father CNIC, or Household code..."
            className="pl-9"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <TenantLink href="/admin/students/promote">
              <ArrowUpCircle className="h-4 w-4" />
              Bulk Promote Class
            </TenantLink>
          </Button>

          <Dialog
            open={admitOpen}
            onOpenChange={(next) => {
              setAdmitOpen(next);
              if (next) setAdmitSession((s) => s + 1);
            }}
          >
            <DialogTrigger asChild>
              <Button size="sm" disabled={!data.canAdmitMoreStudents}>
                <UserPlus className="h-4 w-4" />
                Direct Admit Student
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-3xl">
              <DialogHeader>
                <DialogTitle>Direct Student Admission & Kinship</DialogTitle>
                <DialogDescription>
                  Enroll a student directly. Entering an existing Father CNIC or
                  mobile links the student to the same household automatically.
                </DialogDescription>
              </DialogHeader>
              <DirectAdmitFormBody
                key={admitSession}
                slug={slug}
                schoolCity={schoolCity}
                shiftsEnabled={shiftsEnabled}
                data={data}
                onCancel={closeAdmit}
                onSucceeded={closeAdmit}
              />
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <Tabs defaultValue="students">
        <TabsList>
          <TabsTrigger value="students">
            All Students ({data.students.length})
          </TabsTrigger>
          <TabsTrigger value="kinship">
            Households / Kinship ({data.families.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="students">
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">
                  Campus Student Roster
                </CardTitle>
                <CardDescription className="text-xs">
                  {data.activeStudentCount} active student(s) •{" "}
                  {data.remainingStudentSlots === null
                    ? "Unlimited quota"
                    : `${data.remainingStudentSlots} slot(s) remaining`}
                </CardDescription>
              </div>

              <div className="flex flex-wrap gap-2">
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

                <Select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="w-36"
                >
                  <option value="all">All Statuses</option>
                  <option value="active">Active</option>
                  <option value="graduated">Graduated</option>
                  <option value="left">Left (SLC)</option>
                  <option value="expelled">Expelled</option>
                </Select>
              </div>
            </CardHeader>

            <CardContent>
              {filteredStudents.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                  No students match these filters. Admit your first student from{" "}
                  <TenantLink href="/admin/admissions" className="underline">
                    Walk-In Admissions
                  </TenantLink>{" "}
                  or click <strong>Direct Admit Student</strong> above.
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Admission #</TableHead>
                      <TableHead>Student</TableHead>
                      <TableHead>Class & Section</TableHead>
                      <TableHead>Household & Siblings</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Profile</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredStudents.map((st) => (
                      <TableRow key={st.id}>
                        <TableCell className="font-mono text-xs">
                          {st.admission_no}
                        </TableCell>
                        <TableCell>
                          <TenantLink
                            href={`/admin/students/${st.id}`}
                            className="font-medium text-foreground hover:text-primary hover:underline"
                          >
                            {st.full_name}
                          </TenantLink>
                          <div className="text-xs text-muted-foreground">
                            DOB {st.date_of_birth}
                            {st.b_form_no ? ` • B-Form ${st.b_form_no}` : ""}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs">
                          <div className="font-medium">
                            {st.classRow?.name ?? "—"}
                            {st.sectionRow ? ` — ${st.sectionRow.name}` : ""}
                          </div>
                          <div className="text-muted-foreground">
                            {SHIFT_LABELS[st.shift]}
                            {st.roll_no ? ` • Roll ${st.roll_no}` : ""}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs">
                          <div className="font-medium">
                            {st.family?.father_name ?? "—"}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-muted-foreground">
                            <span className="font-mono">
                              {st.family?.family_code}
                            </span>
                            {st.siblingCount > 1 ? (
                              <Badge variant="outline" className="text-[10px]">
                                Sibling #{st.sibling_order} of {st.siblingCount}
                              </Badge>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant={STUDENT_STATUS_BADGE[st.status]}>
                            {STUDENT_STATUS_LABELS[st.status]}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button asChild size="sm" variant="outline">
                            <TenantLink href={`/admin/students/${st.id}`}>
                              Profile
                              <ArrowRight className="h-3.5 w-3.5" />
                            </TenantLink>
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="kinship">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Users className="h-4 w-4 text-primary" />
                Household & Sibling Kinship Directory
              </CardTitle>
              <CardDescription className="text-xs">
                Students linked via shared Father CNIC or Mobile receive sibling
                fee discounts and unified Parent Portal visibility.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {filteredFamilies.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                  No households recorded yet.
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Household</TableHead>
                      <TableHead>Father CNIC & Mobile</TableHead>
                      <TableHead>Linked Children</TableHead>
                      <TableHead>Discount & Portal</TableHead>
                      <TableHead className="text-right">Manage</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredFamilies.map((fam) => (
                      <TableRow key={fam.id}>
                        <TableCell>
                          <div className="font-mono text-xs text-muted-foreground">
                            {fam.family_code}
                          </div>
                          <div className="font-medium">{fam.father_name}</div>
                        </TableCell>
                        <TableCell className="text-xs">
                          <div className="font-mono">{fam.father_cnic}</div>
                          <div className="text-muted-foreground">
                            {formatPkPhoneDisplay(fam.father_phone)}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1.5">
                            {fam.students.map((child) => (
                              <TenantLink
                                key={child.id}
                                href={`/admin/students/${child.id}`}
                                className="inline-flex items-center gap-1 rounded-md border border-border bg-secondary/50 px-2 py-0.5 text-xs hover:border-primary"
                              >
                                <span className="font-medium">
                                  #{child.sibling_order} {child.full_name}
                                </span>
                                <span className="text-muted-foreground">
                                  ({classMap.get(child.class_id) ?? "Class"})
                                </span>
                              </TenantLink>
                            ))}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs">
                          <div className="flex flex-wrap gap-1.5">
                            <Badge
                              variant={
                                Number(fam.sibling_discount_percent) > 0
                                  ? "success"
                                  : "outline"
                              }
                            >
                              {fam.sibling_discount_percent}% Sibling Discount
                            </Badge>
                            <Badge
                              variant={
                                fam.parent_user_id ? "default" : "secondary"
                              }
                            >
                              {fam.parent_user_id
                                ? "Parent Login Linked"
                                : "No Login"}
                            </Badge>
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setEditingFamily(fam);
                              setFamilySession((s) => s + 1);
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit Household
                          </Button>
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

      {/* Edit Family Kinship & Parent Login Dialog */}
      <Dialog
        open={Boolean(editingFamily)}
        onOpenChange={(next) => {
          if (!next) setEditingFamily(null);
        }}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              Edit Household — {editingFamily?.family_code}
            </DialogTitle>
            <DialogDescription>
              Father CNIC {editingFamily?.father_cnic}. Configure sibling fee
              discount percentage and optionally provision a Parent Portal login.
            </DialogDescription>
          </DialogHeader>
          {editingFamily ? (
            <EditFamilyFormBody
              key={`${editingFamily.id}-${familySession}`}
              slug={slug}
              family={editingFamily}
              serviceRoleConfigured={data.serviceRoleConfigured}
              onCancel={closeFamily}
              onSucceeded={closeFamily}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

