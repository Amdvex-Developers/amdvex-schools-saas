"use client";

import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { Pencil, UserPlus, Users } from "lucide-react";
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
import { formatPkPhoneDisplay, normalizeCnic } from "@/lib/pk-format";
import {
  addSchoolStaffAction,
  type SchoolActionState,
  updateSchoolStaffAction,
} from "@/lib/school-admin/actions";
import type { SchoolStaffPageData } from "@/lib/school-admin/queries";
import { STAFF_ASSIGNABLE_ROLES } from "@/lib/school-admin/schemas";
import { ROLE_DISPLAY_NAMES } from "@/lib/tenant/subscription";
import { usePreservedAction } from "@/lib/use-preserved-action";
import type { StaffMemberView } from "@/types/database";

const INITIAL_STATE: SchoolActionState = {};

function AddStaffFormBody({
  slug,
  onCancel,
  onSucceeded,
}: {
  slug: string;
  onCancel: () => void;
  onSucceeded: () => void;
}) {
  const [cnic, setCnic] = useState("");
  const boundAction = addSchoolStaffAction.bind(null, slug);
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

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="staff-fullName">Full Name</Label>
          <Input
            id="staff-fullName"
            name="fullName"
            placeholder="e.g. Muhammad Usman Tariq"
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="staff-email">Login Email</Label>
          <Input
            id="staff-email"
            name="email"
            type="email"
            placeholder="teacher@school.edu.pk"
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="staff-phone">Mobile Number</Label>
          <Input
            id="staff-phone"
            name="phone"
            placeholder="0300-1234567"
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="staff-role">Portal Role</Label>
          <Select id="staff-role" name="role" defaultValue="teacher">
            {STAFF_ASSIGNABLE_ROLES.map((role) => (
              <option key={role} value={role}>
                {ROLE_DISPLAY_NAMES[role]}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="staff-cnic">CNIC (Optional)</Label>
          <Input
            id="staff-cnic"
            name="cnic"
            value={cnic}
            onChange={(e) => setCnic(normalizeCnic(e.target.value))}
            placeholder="35202-1234567-1"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="staff-designation">Designation</Label>
          <Input
            id="staff-designation"
            name="designation"
            placeholder="e.g. Senior Math Teacher"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="staff-employeeCode">Employee Code</Label>
          <Input
            id="staff-employeeCode"
            name="employeeCode"
            placeholder="e.g. EMP-014"
          />
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="staff-password">Initial Password</Label>
          <Input
            id="staff-password"
            name="password"
            type="password"
            placeholder="Minimum 8 characters (leave empty only if user already registered)"
          />
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Close
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Creating Account..." : "Save Staff Member"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function AddStaffDialog({
  slug,
  disabled,
}: {
  slug: string;
  disabled: boolean;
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
        <Button size="sm" disabled={disabled}>
          <UserPlus className="h-4 w-4" />
          Add Staff Member
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Create Campus Staff Login</DialogTitle>
          <DialogDescription>
            Provision a Teacher, Fee Accountant, or Co-Principal account inside
            your school subdomain.
          </DialogDescription>
        </DialogHeader>

        <AddStaffFormBody
          key={sessionKey}
          slug={slug}
          onCancel={closeDialog}
          onSucceeded={closeDialog}
        />
      </DialogContent>
    </Dialog>
  );
}

function EditStaffFormBody({
  slug,
  member,
  onCancel,
  onSucceeded,
}: {
  slug: string;
  member: StaffMemberView;
  onCancel: () => void;
  onSucceeded: () => void;
}) {
  const boundAction = updateSchoolStaffAction.bind(null, slug);
  const { formRef, state, pending, handleSubmit } = usePreservedAction(
    boundAction,
    INITIAL_STATE
  );

  useEffect(() => {
    if (state.success) {
      const timer = setTimeout(onSucceeded, 600);
      return () => clearTimeout(timer);
    }
  }, [state.success, onSucceeded]);

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="space-y-4">
      <input type="hidden" name="membershipId" value={member.membershipId} />
      <SchoolActionFeedback state={state} />

      <div className="space-y-1.5">
        <Label htmlFor={`role-${member.membershipId}`}>Portal Role</Label>
        <Select
          id={`role-${member.membershipId}`}
          name="role"
          defaultValue={member.role}
        >
          {STAFF_ASSIGNABLE_ROLES.map((role) => (
            <option key={role} value={role}>
              {ROLE_DISPLAY_NAMES[role]}
            </option>
          ))}
        </Select>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`desig-${member.membershipId}`}>Designation</Label>
        <Input
          id={`desig-${member.membershipId}`}
          name="designation"
          defaultValue={member.designation ?? ""}
          placeholder="e.g. Fee Accountant"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`code-${member.membershipId}`}>Employee Code</Label>
        <Input
          id={`code-${member.membershipId}`}
          name="employeeCode"
          defaultValue={member.employeeCode ?? ""}
          placeholder="e.g. EMP-002"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`status-${member.membershipId}`}>Access Status</Label>
        <Select
          id={`status-${member.membershipId}`}
          name="isActive"
          defaultValue={member.isActive ? "true" : "false"}
        >
          <option value="true">Active (Can Sign In)</option>
          <option value="false">Inactive (Access Revoked)</option>
        </Select>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Close
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Updating..." : "Save Changes"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function EditStaffDialog({
  slug,
  member,
  isSelf,
}: {
  slug: string;
  member: StaffMemberView;
  isSelf: boolean;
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
        <Button size="sm" variant="outline">
          <Pencil className="h-3.5 w-3.5" />
          Edit
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Update Staff Access</DialogTitle>
          <DialogDescription>
            {member.fullName} {isSelf ? "(Your account)" : ""}
          </DialogDescription>
        </DialogHeader>

        <EditStaffFormBody
          key={sessionKey}
          slug={slug}
          member={member}
          onCancel={closeDialog}
          onSucceeded={closeDialog}
        />
      </DialogContent>
    </Dialog>
  );
}

export function StaffManager({
  slug,
  currentUserId,
  data,
}: {
  slug: string;
  currentUserId: string;
  data: SchoolStaffPageData;
}) {
  return (
    <div className="space-y-6">
      {!data.serviceRoleConfigured ? (
        <Alert variant="warning">
          <p className="text-sm">
            <code>SUPABASE_SERVICE_ROLE_KEY</code> is missing in{" "}
            <code>.env.local</code>, so creating brand-new staff Auth logins is
            disabled until configured.
          </p>
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2">
              <Users className="h-4 w-4 text-primary" />
              Active Staff Accounts
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {data.activeStaffCount}
              {data.maxStaffLimit ? ` / ${data.maxStaffLimit}` : ""}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {data.remainingStaffSlots !== null
              ? `${data.remainingStaffSlots} staff slots remaining on plan`
              : "Unlimited staff slots"}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Teachers</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {
                data.staff.filter((s) => s.isActive && s.role === "teacher")
                  .length
              }
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Class teachers & subject faculty
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Accountants & Admins</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {
                data.staff.filter(
                  (s) =>
                    s.isActive &&
                    (s.role === "accountant" || s.role === "school_admin")
                ).length
              }
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Cashier POS & campus principals
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-lg">Campus Staff Directory</CardTitle>
            <CardDescription>
              Each staff member signs in at your school subdomain and is scoped
              strictly to their role.
            </CardDescription>
          </div>
          <AddStaffDialog
            slug={slug}
            disabled={!data.serviceRoleConfigured || !data.canAddMoreStaff}
          />
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Staff Member</TableHead>
                <TableHead>Role & Designation</TableHead>
                <TableHead>Contact / CNIC</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.staff.map((member) => {
                const isSelf = member.userId === currentUserId;
                return (
                  <TableRow key={member.membershipId}>
                    <TableCell>
                      <div className="space-y-0.5">
                        <p className="font-medium">
                          {member.fullName}{" "}
                          {isSelf ? (
                            <Badge variant="outline" className="ml-1 text-[10px]">
                              You
                            </Badge>
                          ) : null}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {member.email ?? "No email"}
                          {member.employeeCode
                            ? ` • ${member.employeeCode}`
                            : ""}
                        </p>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="space-y-1">
                        <Badge variant="secondary">
                          {ROLE_DISPLAY_NAMES[member.role]}
                        </Badge>
                        {member.designation ? (
                          <p className="text-xs text-muted-foreground">
                            {member.designation}
                          </p>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      <p>
                        {member.phone
                          ? formatPkPhoneDisplay(member.phone)
                          : "—"}
                      </p>
                      {member.cnic ? (
                        <p className="font-mono">{member.cnic}</p>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={member.isActive ? "success" : "destructive"}
                      >
                        {member.isActive ? "Active" : "Inactive"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <EditStaffDialog
                        slug={slug}
                        member={member}
                        isSelf={isSelf}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
