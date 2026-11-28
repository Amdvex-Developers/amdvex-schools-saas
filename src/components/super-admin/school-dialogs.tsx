"use client";

import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  MessageSquarePlus,
  Pencil,
  Plus,
} from "lucide-react";
import { AccentColorPicker } from "@/components/ui/accent-color-picker";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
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
import { Textarea } from "@/components/ui/textarea";
import { PAKISTAN_PROVINCES, formatPKR } from "@/lib/pk-format";
import { WhatsAppOnboardingFields } from "@/components/comms/whatsapp-onboarding-fields";
import type { BrokerSummaryRow } from "@/lib/brokers/queries";
import {
  superAdminAllocateCreditsAction,
  superAdminCreateSchoolAction,
  superAdminManageSubscriptionAction,
  superAdminUpdateSchoolAction,
  type ActionResultState,
} from "@/lib/super-admin/actions";
import { slugifySchoolName, type SchoolWithPlan } from "@/lib/super-admin/schemas";
import { usePreservedAction } from "@/lib/use-preserved-action";
import type { SubscriptionPlan } from "@/types/database";

export interface SchoolDialogPrefill {
  schoolName: string;
  city: string;
  principalName: string;
  principalPhone: string;
  referredByBrokerId?: string;
  referralCodeUsed?: string;
  sourceLeadId?: string;
}

const INITIAL_STATE: ActionResultState = {};

function ActionFeedback({ state }: { state: ActionResultState }) {
  if (state.error) {
    return (
      <Alert variant="destructive">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="space-y-1 text-xs">
          <p className="font-medium text-sm">{state.error}</p>
          {state.fieldErrors
            ? Object.entries(state.fieldErrors).map(([field, msgs]) =>
                msgs?.[0] ? (
                  <p key={field}>
                    <span className="font-mono">{field}:</span> {msgs[0]}
                  </p>
                ) : null
              )
            : null}
        </div>
      </Alert>
    );
  }
  if (state.success && state.message) {
    return (
      <Alert variant="info">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <p className="text-sm">{state.message}</p>
      </Alert>
    );
  }
  return null;
}

function CreateSchoolFormBody({
  plans,
  brokers = [],
  prefill,
  onCancel,
  onSucceeded,
}: {
  plans: SubscriptionPlan[];
  brokers?: BrokerSummaryRow[];
  prefill?: SchoolDialogPrefill;
  onCancel: () => void;
  onSucceeded: () => void;
}) {
  const [schoolName, setSchoolName] = useState(prefill?.schoolName ?? "");
  const [slug, setSlug] = useState(
    prefill?.schoolName ? slugifySchoolName(prefill.schoolName) : ""
  );
  const [slugEdited, setSlugEdited] = useState(false);
  const [primaryColor, setPrimaryColor] = useState("#065F46");
  const [selectedBrokerId, setSelectedBrokerId] = useState(
    prefill?.referredByBrokerId ?? ""
  );
  const { formRef, state, pending, handleSubmit } = usePreservedAction(
    superAdminCreateSchoolAction,
    INITIAL_STATE
  );

  const selectedBroker = brokers.find((b) => b.id === selectedBrokerId);
  const activeReferralCode =
    selectedBroker?.referral_code ?? prefill?.referralCodeUsed ?? "";

  useEffect(() => {
    if (state.success) {
      formRef.current?.reset();
      const t = setTimeout(onSucceeded, 600);
      return () => clearTimeout(t);
    }
  }, [state.success, formRef, onSucceeded]);

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="space-y-5">
      {prefill?.sourceLeadId ? (
        <input type="hidden" name="sourceLeadId" value={prefill.sourceLeadId} />
      ) : null}
      {selectedBrokerId ? (
        <input
          type="hidden"
          name="referredByBrokerId"
          value={selectedBrokerId}
        />
      ) : null}
      {activeReferralCode ? (
        <input
          type="hidden"
          name="referralCodeUsed"
          value={activeReferralCode}
        />
      ) : null}

      <ActionFeedback state={state} />

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="sa-schoolName">School Name</Label>
          <Input
            id="sa-schoolName"
            name="schoolName"
            value={schoolName}
            onChange={(e) => {
              const val = e.target.value;
              setSchoolName(val);
              if (!slugEdited) setSlug(slugifySchoolName(val));
            }}
            placeholder="Al-Noor Public High School"
            required
          />
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="sa-slug">Campus Portal Slug</Label>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs text-muted-foreground shrink-0">
              /tenant/
            </span>
            <Input
              id="sa-slug"
              name="slug"
              value={slug}
              onChange={(e) => {
                setSlugEdited(true);
                setSlug(e.target.value.toLowerCase());
              }}
              placeholder="al-noor-lahore"
              className="font-mono"
              required
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="sa-city">City</Label>
          <Input
            id="sa-city"
            name="city"
            defaultValue={prefill?.city ?? "Lahore"}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="sa-province">Province / Territory</Label>
          <Select id="sa-province" name="province" defaultValue="Punjab">
            {PAKISTAN_PROVINCES.map((prov) => (
              <option key={prov} value={prov}>
                {prov}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="sa-schoolPhone">School Phone</Label>
          <Input
            id="sa-schoolPhone"
            name="schoolPhone"
            placeholder="0300-1234567"
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="sa-schoolEmail">School Official Email</Label>
          <Input
            id="sa-schoolEmail"
            name="schoolEmail"
            type="email"
            placeholder="info@alnoor.edu.pk"
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="sa-planId">Monthly Plan</Label>
          <Select
            id="sa-planId"
            name="planId"
            defaultValue={plans[1]?.id ?? plans[0]?.id ?? ""}
          >
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} — {formatPKR(p.monthly_price_pkr)}/mo ({p.max_students}{" "}
                students)
              </option>
            ))}
          </Select>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1.5">
            <Label htmlFor="sa-initialStatus">Status</Label>
            <Select
              id="sa-initialStatus"
              name="initialStatus"
              defaultValue="active"
            >
              <option value="active">Active (Paid)</option>
              <option value="trial">14-Day Trial</option>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sa-billingCycle">Cycle</Label>
            <Select
              id="sa-billingCycle"
              name="billingCycle"
              defaultValue="monthly"
            >
              <option value="monthly">Monthly</option>
              <option value="quarterly">Quarterly</option>
              <option value="annual">Annual</option>
            </Select>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label>Campus Shifts</Label>
          <div className="flex items-center gap-4 pt-2 text-sm">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                name="shiftsEnabled"
                value="morning"
                defaultChecked
                className="h-4 w-4 accent-primary"
              />
              Morning
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                name="shiftsEnabled"
                value="evening"
                className="h-4 w-4 accent-primary"
              />
              Evening
            </label>
          </div>
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="sa-primaryColor">Portal Accent Color</Label>
          <AccentColorPicker
            id="sa-primaryColor"
            name="primaryColor"
            value={primaryColor}
            onChange={setPrimaryColor}
            showPreviewPill
          />
        </div>

        {brokers.length > 0 || prefill?.referredByBrokerId ? (
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="sa-broker">Referred by Partner Broker (Optional)</Label>
            <Select
              id="sa-broker"
              value={selectedBrokerId}
              onChange={(e) => setSelectedBrokerId(e.target.value)}
            >
              <option value="">Direct Platform Provisioning (No Broker)</option>
              {brokers.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.full_name} ({b.referral_code})
                </option>
              ))}
            </Select>
          </div>
        ) : null}
      </div>

      <div className="border-t border-border pt-4 space-y-3">
        <p className="text-sm font-semibold">
          Initial Principal / School Admin Account
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="sa-principalName">Principal Full Name</Label>
            <Input
              id="sa-principalName"
              name="principalName"
              defaultValue={prefill?.principalName ?? ""}
              placeholder="Prof. Tariq Mahmood"
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sa-principalPhone">Principal Mobile</Label>
            <Input
              id="sa-principalPhone"
              name="principalPhone"
              defaultValue={prefill?.principalPhone ?? ""}
              placeholder="0321-7654321"
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sa-principalEmail">Principal Login Email</Label>
            <Input
              id="sa-principalEmail"
              name="principalEmail"
              type="email"
              placeholder="principal@alnoor.edu.pk"
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sa-principalPassword">Temporary Password</Label>
            <Input
              id="sa-principalPassword"
              name="principalPassword"
              type="password"
              minLength={8}
              placeholder="Minimum 8 characters"
              required
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="sa-principalCnic">Principal CNIC (Optional)</Label>
            <Input
              id="sa-principalCnic"
              name="principalCnic"
              placeholder="35202-1234567-1"
            />
          </div>
        </div>
      </div>

      <WhatsAppOnboardingFields idPrefix="sa" />

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Provisioning..." : "Create School Campus"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function CreateSchoolDialog({
  plans,
  brokers = [],
  prefill,
  controlledOpen,
  onControlledOpenChange,
  hideTrigger = false,
}: {
  plans: SubscriptionPlan[];
  rootDomain?: string;
  brokers?: BrokerSummaryRow[];
  prefill?: SchoolDialogPrefill;
  controlledOpen?: boolean;
  onControlledOpenChange?: (next: boolean) => void;
  hideTrigger?: boolean;
}) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const [sessionKey, setSessionKey] = useState(0);
  const open = controlledOpen ?? uncontrolledOpen;
  const setOpen = onControlledOpenChange ?? setUncontrolledOpen;
  const closeDialog = useCallback(() => setOpen(false), [setOpen]);

  useLayoutEffect(() => {
    return () => setOpen(false);
  }, [setOpen]);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) setSessionKey((k) => k + 1);
        setOpen(next);
      }}
    >
      {!hideTrigger ? (
        <DialogTrigger asChild>
          <Button>
            <Plus className="h-4 w-4" />
            Onboard New School
          </Button>
        </DialogTrigger>
      ) : null}
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {prefill?.sourceLeadId
              ? "Approve Broker Request & Register School"
              : "Onboard New School Campus"}
          </DialogTitle>
          <DialogDescription>
            Provisions an isolated school workspace, subscription ledger,
            starter Pakistani defaults, and Principal login.
          </DialogDescription>
        </DialogHeader>

        <CreateSchoolFormBody
          key={`${sessionKey}-${prefill?.sourceLeadId ?? "new"}`}
          plans={plans}
          brokers={brokers}
          prefill={prefill}
          onCancel={closeDialog}
          onSucceeded={closeDialog}
        />
      </DialogContent>
    </Dialog>
  );
}

function EditSchoolFormBody({
  school,
  onCancel,
  onSucceeded,
}: {
  school: SchoolWithPlan;
  onCancel: () => void;
  onSucceeded: () => void;
}) {
  const { formRef, state, pending, handleSubmit } = usePreservedAction(
    superAdminUpdateSchoolAction,
    INITIAL_STATE
  );

  useEffect(() => {
    if (state.success) {
      const t = setTimeout(onSucceeded, 500);
      return () => clearTimeout(t);
    }
  }, [state.success, onSucceeded]);

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="space-y-4">
      <input type="hidden" name="tenantId" value={school.id} />
      <ActionFeedback state={state} />

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label>School Name</Label>
          <Input name="name" defaultValue={school.name} required />
        </div>
        <div className="space-y-1.5">
          <Label>Short Name</Label>
          <Input
            name="shortName"
            defaultValue={school.short_name ?? ""}
            placeholder="AL-NOOR"
          />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label>Portal Accent Color</Label>
          <AccentColorPicker
            name="primaryColor"
            defaultValue={school.primary_color}
            showPreviewPill
          />
        </div>
        <div className="space-y-1.5">
          <Label>City</Label>
          <Input name="city" defaultValue={school.city} required />
        </div>
        <div className="space-y-1.5">
          <Label>Province</Label>
          <Select name="province" defaultValue={school.province}>
            {PAKISTAN_PROVINCES.map((prov) => (
              <option key={prov} value={prov}>
                {prov}
              </option>
            ))}
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Phone</Label>
          <Input name="phone" defaultValue={school.phone ?? ""} />
        </div>
        <div className="space-y-1.5">
          <Label>Email</Label>
          <Input name="email" defaultValue={school.email ?? ""} />
        </div>
        <div className="space-y-1.5">
          <Label>BISE Reg No.</Label>
          <Input
            name="registrationNo"
            defaultValue={school.registration_no ?? ""}
          />
        </div>
        <div className="space-y-1.5">
          <Label>EMIS Code</Label>
          <Input name="emisCode" defaultValue={school.emis_code ?? ""} />
        </div>
        <div className="space-y-1.5">
          <Label>Student Limit Override</Label>
          <Input
            name="maxStudentsOverride"
            type="number"
            min={1}
            placeholder={`Plan default (${school.plan?.max_students ?? "—"})`}
            defaultValue={school.max_students_override ?? ""}
          />
        </div>
        <div className="space-y-1.5">
          <Label>Shifts Enabled</Label>
          <div className="flex gap-4 pt-2 text-sm">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                name="shiftsEnabled"
                value="morning"
                defaultChecked={school.shifts_enabled.includes("morning")}
                className="h-4 w-4 accent-primary"
              />
              Morning
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                name="shiftsEnabled"
                value="evening"
                defaultChecked={school.shifts_enabled.includes("evening")}
                className="h-4 w-4 accent-primary"
              />
              Evening
            </label>
          </div>
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label>Campus Address</Label>
          <Textarea name="address" defaultValue={school.address ?? ""} />
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : "Save Changes"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function EditSchoolDialog({ school }: { school: SchoolWithPlan }) {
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
        <Button variant="outline" size="sm">
          <Pencil className="h-3.5 w-3.5" />
          Edit
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit School Profile</DialogTitle>
          <DialogDescription>
            Subdomain <code>{school.slug}</code> • ID <code>{school.id}</code>
          </DialogDescription>
        </DialogHeader>
        <EditSchoolFormBody
          key={sessionKey}
          school={school}
          onCancel={closeDialog}
          onSucceeded={closeDialog}
        />
      </DialogContent>
    </Dialog>
  );
}

function ManageSubscriptionFormBody({
  school,
  plans,
  onCancel,
  onSucceeded,
}: {
  school: SchoolWithPlan;
  plans: SubscriptionPlan[];
  onCancel: () => void;
  onSucceeded: () => void;
}) {
  const [status, setStatus] = useState<string>(school.status);
  const { formRef, state, pending, handleSubmit } = usePreservedAction(
    superAdminManageSubscriptionAction,
    INITIAL_STATE
  );

  useEffect(() => {
    if (state.success) {
      const t = setTimeout(onSucceeded, 500);
      return () => clearTimeout(t);
    }
  }, [state.success, onSucceeded]);

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="space-y-4">
      <input type="hidden" name="tenantId" value={school.id} />
      <ActionFeedback state={state} />

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label>Assigned Subscription Plan</Label>
          <Select
            name="planId"
            defaultValue={school.subscription_plan_id ?? plans[0]?.id ?? ""}
          >
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({formatPKR(p.monthly_price_pkr)}/mo • {p.max_students}{" "}
                students)
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label>Workspace Status</Label>
          <Select
            name="status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="active">Active (Operational)</option>
            <option value="trial">Trial (14 Days)</option>
            <option value="past_due">Past Due (Locked)</option>
            <option value="suspended">Suspended (Locked)</option>
            <option value="cancelled">Cancelled (Locked)</option>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label>Extend Subscription Period</Label>
          <Select name="extendMonths" defaultValue="1">
            <option value="0">Keep current expiry date</option>
            <option value="1">+1 Month</option>
            <option value="3">+3 Months (Quarterly)</option>
            <option value="6">+6 Months</option>
            <option value="12">+12 Months (Annual)</option>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label>Billing Cycle</Label>
          <Select name="billingCycle" defaultValue="monthly">
            <option value="monthly">Monthly</option>
            <option value="quarterly">Quarterly</option>
            <option value="annual">Annual</option>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label>Payment Reference</Label>
          <Input
            name="paymentReference"
            placeholder="JazzCash / Bank IBFT Ref"
          />
        </div>

        {status === "suspended" ? (
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Suspension Notice (shown to school)</Label>
            <Textarea
              name="suspensionReason"
              defaultValue={school.suspension_reason ?? ""}
              placeholder="Monthly invoice overdue. Contact Amdvex Billing to restore access."
            />
          </div>
        ) : null}
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Updating..." : "Update Subscription"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function ManageSubscriptionDialog({
  school,
  plans,
}: {
  school: SchoolWithPlan;
  plans: SubscriptionPlan[];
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
        <Button variant="outline" size="sm">
          <CreditCard className="h-3.5 w-3.5" />
          Plan / Status
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Subscription &amp; Access Control</DialogTitle>
          <DialogDescription>
            {school.name} • Current ends{" "}
            {new Date(school.subscription_ends_at).toLocaleDateString("en-PK", {
              dateStyle: "medium",
            })}
          </DialogDescription>
        </DialogHeader>
        <ManageSubscriptionFormBody
          key={sessionKey}
          school={school}
          plans={plans}
          onCancel={closeDialog}
          onSucceeded={closeDialog}
        />
      </DialogContent>
    </Dialog>
  );
}

function AllocateCreditsFormBody({
  school,
  onCancel,
  onSucceeded,
}: {
  school: SchoolWithPlan;
  onCancel: () => void;
  onSucceeded: () => void;
}) {
  const [delta, setDelta] = useState("1000");
  const { formRef, state, pending, handleSubmit } = usePreservedAction(
    superAdminAllocateCreditsAction,
    INITIAL_STATE
  );

  useEffect(() => {
    if (state.success) {
      const t = setTimeout(onSucceeded, 500);
      return () => clearTimeout(t);
    }
  }, [state.success, onSucceeded]);

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="space-y-4">
      <input type="hidden" name="tenantId" value={school.id} />
      <ActionFeedback state={state} />

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Channel</Label>
          <Select name="channel" defaultValue="sms">
            <option value="sms">Branded SMS</option>
            <option value="whatsapp">WhatsApp API</option>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Credits (+/-)</Label>
          <Input
            name="creditsDelta"
            type="number"
            value={delta}
            onChange={(e) => setDelta(e.target.value)}
            required
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {[500, 1000, 2500, 5000].map((preset) => (
          <Button
            key={preset}
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setDelta(String(preset))}
          >
            +{preset.toLocaleString("en-PK")}
          </Button>
        ))}
      </div>

      <div className="space-y-1.5">
        <Label>Allocation Reason</Label>
        <Input
          name="reason"
          placeholder="Monthly quota top-up / Purchased add-on bundle"
          required
        />
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Applying..." : "Apply Credits"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function AllocateCreditsDialog({ school }: { school: SchoolWithPlan }) {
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
        <Button variant="outline" size="sm">
          <MessageSquarePlus className="h-3.5 w-3.5" />
          Credits
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Allocate SMS / WhatsApp Credits</DialogTitle>
          <DialogDescription>
            {school.name} • Current: {school.sms_credits_balance} SMS /{" "}
            {school.whatsapp_credits_balance} WhatsApp
          </DialogDescription>
        </DialogHeader>
        <AllocateCreditsFormBody
          key={sessionKey}
          school={school}
          onCancel={closeDialog}
          onSucceeded={closeDialog}
        />
      </DialogContent>
    </Dialog>
  );
}
