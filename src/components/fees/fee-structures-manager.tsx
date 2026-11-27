"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useState,
} from "react";
import {
  Award,
  CreditCard,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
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
  deleteFeeStructureAction,
  saveGatewayConfigAction,
  seedDefaultFeeHeadsAction,
  toggleStudentScholarshipAction,
  upsertFeeHeadAction,
  upsertFeeStructureAction,
  upsertStudentScholarshipAction,
  type FeesActionState,
} from "@/lib/fees/actions";
import type {
  AccountantWorkspaceData,
  GatewayPublicStatus,
} from "@/lib/fees/queries";
import { FEE_FREQUENCY_LABELS } from "@/lib/fees/schemas";
import { formatPKR } from "@/lib/pk-format";
import { usePreservedAction } from "@/lib/use-preserved-action";
import type { AppRole } from "@/types/database";

const INITIAL_STATE: FeesActionState = {};

function AddFeeHeadFormBody({
  slug,
  onCancel,
  onSucceeded,
}: {
  slug: string;
  onCancel: () => void;
  onSucceeded: () => void;
}) {
  const boundAction = upsertFeeHeadAction.bind(null, slug);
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
      <div className="space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="fh-name">Fee Head Name</Label>
          <Input
            id="fh-name"
            name="name"
            placeholder="e.g. Monthly Tuition Fee"
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="fh-freq">Billing Frequency</Label>
          <Select id="fh-freq" name="frequency" defaultValue="monthly">
            <option value="monthly">Monthly</option>
            <option value="annual">Annual</option>
            <option value="exam">Examination</option>
            <option value="one_time">One-Time</option>
          </Select>
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
          <input
            type="checkbox"
            name="isRefundable"
            className="h-4 w-4 accent-primary"
          />
          Refundable Security Deposit
        </label>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : "Save Fee Head"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function UpsertStructureFormBody({
  slug,
  data,
  onCancel,
  onSucceeded,
}: {
  slug: string;
  data: AccountantWorkspaceData;
  onCancel: () => void;
  onSucceeded: () => void;
}) {
  const defaultYearId =
    data.years.find((y) => y.is_current)?.id ?? data.years[0]?.id ?? "";

  const boundAction = upsertFeeStructureAction.bind(null, slug);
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
          <Label htmlFor="fs-year">Academic Year</Label>
          <Select
            id="fs-year"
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
          <Label htmlFor="fs-class">Class</Label>
          <Select id="fs-class" name="classId" defaultValue={data.classes[0]?.id ?? ""} required>
            {data.classes.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.name}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="fs-head">Fee Head</Label>
          <Select
            id="fs-head"
            name="feeHeadId"
            defaultValue={
              data.feeHeads.find((h) => h.frequency === "monthly")?.id ??
              data.feeHeads[0]?.id ??
              ""
            }
            required
          >
            {data.feeHeads.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name} ({FEE_FREQUENCY_LABELS[h.frequency]})
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="fs-amount">Amount (PKR)</Label>
          <Input
            id="fs-amount"
            name="amountPkr"
            type="number"
            min={0}
            step="50"
            defaultValue={4500}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="fs-due">Monthly Due Day (1–28)</Label>
          <Input
            id="fs-due"
            name="dueDayOfMonth"
            type="number"
            min={1}
            max={28}
            defaultValue={10}
            required
          />
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="fs-late">Default Late Fee (PKR)</Label>
          <Input
            id="fs-late"
            name="lateFeePkr"
            type="number"
            min={0}
            step="50"
            defaultValue={200}
          />
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={pending || data.feeHeads.length === 0 || data.classes.length === 0}
        >
          {pending ? "Saving..." : "Save Structure Rule"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function AddScholarshipFormBody({
  slug,
  data,
  onCancel,
  onSucceeded,
}: {
  slug: string;
  data: AccountantWorkspaceData;
  onCancel: () => void;
  onSucceeded: () => void;
}) {
  const boundAction = upsertStudentScholarshipAction.bind(null, slug);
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
          <Label htmlFor="sch-student">Student</Label>
          <Select
            id="sch-student"
            name="studentId"
            defaultValue={data.students[0]?.id ?? ""}
            required
          >
            {data.students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.full_name} ({s.admission_no} — {s.className})
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="sch-title">Scholarship / Concession Title</Label>
          <Input
            id="sch-title"
            name="title"
            placeholder="e.g. Merit Scholarship 25% or Orphan Fee Waiver"
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="sch-mode">Discount Type</Label>
          <Select id="sch-mode" name="discountMode" defaultValue="percent">
            <option value="percent">Percentage (%)</option>
            <option value="fixed_pkr">Fixed Amount (PKR)</option>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="sch-val">Discount Value</Label>
          <Input
            id="sch-val"
            name="discountValue"
            type="number"
            min={1}
            step="1"
            placeholder="e.g. 25 or 1000"
            required
          />
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="sch-head">Applies To Fee Head (Optional)</Label>
          <Select id="sch-head" name="appliesToFeeHeadId" defaultValue="">
            <option value="">All Billed Fee Heads</option>
            {data.feeHeads.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending || data.students.length === 0}>
          {pending ? "Saving..." : "Assign Scholarship"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function GatewayConfigCard({
  slug,
  gw,
  canEdit,
}: {
  slug: string;
  gw: GatewayPublicStatus;
  canEdit: boolean;
}) {
  const [enabled, setEnabled] = useState(gw.isEnabled);
  const [sandbox, setSandbox] = useState(gw.isSandbox);
  const boundAction = saveGatewayConfigAction.bind(null, slug);
  const { formRef, state, pending, handleSubmit } = usePreservedAction(
    boundAction,
    INITIAL_STATE
  );

  const label = gw.provider === "jazzcash" ? "JazzCash" : "EasyPaisa";

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <CreditCard className="h-4 w-4 text-primary" />
            {label} Merchant & Online Wallet
          </CardTitle>
          <Badge variant={gw.isEnabled ? "success" : "outline"}>
            {gw.isEnabled ? (gw.isSandbox ? "Sandbox Active" : "Live") : "Disabled"}
          </Badge>
        </div>
        <CardDescription className="text-xs">
          Webhook endpoint:{" "}
          <code className="font-mono">/api/webhooks/payments/{gw.provider}</code>
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form ref={formRef} onSubmit={handleSubmit} className="space-y-3">
          <SchoolActionFeedback state={state} />
          <input type="hidden" name="provider" value={gw.provider} />

          <div className="flex flex-wrap gap-4 text-xs">
            <label className="flex cursor-pointer items-center gap-2 font-medium">
              <input
                type="checkbox"
                name="isEnabled"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                disabled={!canEdit}
                className="h-4 w-4 accent-primary"
              />
              Enable {label} for Parents
            </label>
            <label className="flex cursor-pointer items-center gap-2 font-medium">
              <input
                type="checkbox"
                name="isSandbox"
                checked={sandbox}
                onChange={(e) => setSandbox(e.target.checked)}
                disabled={!canEdit}
                className="h-4 w-4 accent-primary"
              />
              Sandbox Testing Mode
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor={`gw-merch-${gw.provider}`}>
                Merchant ID / Wallet No.
              </Label>
              <Input
                id={`gw-merch-${gw.provider}`}
                name="merchantId"
                defaultValue={gw.merchantId ?? ""}
                placeholder="e.g. MC12345 or 0300-1234567"
                disabled={!canEdit}
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor={`gw-store-${gw.provider}`}>
                Store ID / Account Title
              </Label>
              <Input
                id={`gw-store-${gw.provider}`}
                name="accountTitle"
                defaultValue={gw.storeId ?? ""}
                placeholder="e.g. Digital Skill Spot School"
                disabled={!canEdit}
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor={`gw-sec-${gw.provider}`}>
                Webhook HMAC Secret {gw.webhookConfigured ? "(Configured)" : "(Optional)"}
              </Label>
              <Input
                id={`gw-sec-${gw.provider}`}
                name="webhookSecret"
                type="password"
                placeholder={
                  gw.webhookConfigured
                    ? "Leave blank to keep existing secret"
                    : "Enter HMAC signing secret"
                }
                disabled={!canEdit}
              />
            </div>
          </div>

          {canEdit ? (
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? "Saving..." : `Save ${label} Config`}
            </Button>
          ) : (
            <p className="text-xs text-muted-foreground">
              Only School Principal (school_admin) can modify gateway credentials.
            </p>
          )}
        </form>
      </CardContent>
    </Card>
  );
}

export function FeeStructuresManager({
  slug,
  role,
  data,
}: {
  slug: string;
  role: AppRole;
  data: AccountantWorkspaceData;
}) {
  const [headOpen, setHeadOpen] = useState(false);
  const [headSession, setHeadSession] = useState(0);

  const [structOpen, setStructOpen] = useState(false);
  const [structSession, setStructSession] = useState(0);

  const [schOpen, setSchOpen] = useState(false);
  const [schSession, setSchSession] = useState(0);

  const [actionState, setActionState] = useState<FeesActionState>({});
  const [seeding, setSeeding] = useState(false);

  useLayoutEffect(() => {
    return () => {
      setHeadOpen(false);
      setStructOpen(false);
      setSchOpen(false);
    };
  }, []);

  const closeHead = useCallback(() => setHeadOpen(false), []);
  const closeStruct = useCallback(() => setStructOpen(false), []);
  const closeSch = useCallback(() => setSchOpen(false), []);

  async function handleSeedHeads() {
    setSeeding(true);
    const res = await seedDefaultFeeHeadsAction(slug);
    setActionState(res);
    setSeeding(false);
  }

  async function handleDeleteStructure(id: string) {
    const res = await deleteFeeStructureAction(slug, id);
    setActionState(res);
  }

  async function handleToggleScholarship(id: string, nextActive: boolean) {
    const res = await toggleStudentScholarshipAction(slug, id, nextActive);
    setActionState(res);
  }

  return (
    <div className="space-y-6">
      <SchoolActionFeedback state={actionState} />

      <Tabs defaultValue="structures">
        <TabsList>
          <TabsTrigger value="structures">
            Fee Heads & Class Structures ({data.structures.length})
          </TabsTrigger>
          <TabsTrigger value="scholarships">
            Scholarships & Concessions ({data.scholarships.length})
          </TabsTrigger>
          <TabsTrigger value="gateways">
            JazzCash & EasyPaisa Config
          </TabsTrigger>
        </TabsList>

        <TabsContent value="structures" className="space-y-6">
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">
                  Fee Heads ({data.feeHeads.length})
                </CardTitle>
                <CardDescription className="text-xs">
                  Monthly tuition, lab fees, exam fees, admission fees &
                  refundable deposits.
                </CardDescription>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={seeding}
                  onClick={handleSeedHeads}
                >
                  <Sparkles className="h-4 w-4" />
                  {seeding ? "Seeding..." : "Seed Pakistani Default Heads"}
                </Button>
                <Dialog
                  open={headOpen}
                  onOpenChange={(next) => {
                    setHeadOpen(next);
                    if (next) setHeadSession((s) => s + 1);
                  }}
                >
                  <DialogTrigger asChild>
                    <Button size="sm">
                      <Plus className="h-4 w-4" />
                      Add Fee Head
                    </Button>
                  </DialogTrigger>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>Add Fee Head</DialogTitle>
                      <DialogDescription>
                        Create a billable fee category for your campus.
                      </DialogDescription>
                    </DialogHeader>
                    <AddFeeHeadFormBody
                      key={headSession}
                      slug={slug}
                      onCancel={closeHead}
                      onSucceeded={closeHead}
                    />
                  </DialogContent>
                </Dialog>
              </div>
            </CardHeader>
            <CardContent>
              {data.feeHeads.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No fee heads created yet. Click{" "}
                  <strong>Seed Pakistani Default Heads</strong> to start in one
                  click.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {data.feeHeads.map((h) => (
                    <Badge key={h.id} variant="outline" className="py-1 text-xs">
                      {h.name} • {FEE_FREQUENCY_LABELS[h.frequency]}
                      {h.is_refundable ? " (Refundable)" : ""}
                    </Badge>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">
                  Class-Wise Fee Structure Rules
                </CardTitle>
                <CardDescription className="text-xs">
                  Define monthly/annual PKR fees per academic year and grade.
                </CardDescription>
              </div>

              <Dialog
                open={structOpen}
                onOpenChange={(next) => {
                  setStructOpen(next);
                  if (next) setStructSession((s) => s + 1);
                }}
              >
                <DialogTrigger asChild>
                  <Button size="sm" disabled={data.feeHeads.length === 0}>
                    <Plus className="h-4 w-4" />
                    Set Class Fee
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Configure Class Fee Structure</DialogTitle>
                    <DialogDescription>
                      Upserts fee rule per academic year, class, and fee head.
                    </DialogDescription>
                  </DialogHeader>
                  <UpsertStructureFormBody
                    key={structSession}
                    slug={slug}
                    data={data}
                    onCancel={closeStruct}
                    onSucceeded={closeStruct}
                  />
                </DialogContent>
              </Dialog>
            </CardHeader>
            <CardContent>
              {data.structures.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No fee structure rules set yet. Click{" "}
                  <strong>Set Class Fee</strong> above.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Academic Year</TableHead>
                      <TableHead>Class</TableHead>
                      <TableHead>Fee Head</TableHead>
                      <TableHead>Amount</TableHead>
                      <TableHead>Due Day / Late</TableHead>
                      <TableHead className="text-right">Remove</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.structures.map((st) => (
                      <TableRow key={st.id}>
                        <TableCell className="text-xs">
                          {st.academicYearName}
                        </TableCell>
                        <TableCell className="text-xs font-medium">
                          {st.className}
                        </TableCell>
                        <TableCell className="text-xs">
                          {st.feeHeadName}{" "}
                          <Badge variant="secondary" className="ml-1 text-[10px]">
                            {FEE_FREQUENCY_LABELS[st.frequency]}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-xs font-semibold">
                          {formatPKR(st.amount_pkr)}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          Day {st.due_day_of_month} • Late{" "}
                          {formatPKR(st.late_fee_pkr)}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleDeleteStructure(st.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-destructive" />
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

        <TabsContent value="scholarships" className="space-y-4">
          <Alert variant="info" className="text-xs">
            <Award className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <div>
              <strong>Automatic Kinship + Scholarships:</strong> Household{" "}
              <em>Sibling Discounts</em> from CNIC Kinship stack cleanly on top
              of individual student scholarships during challan generation.
            </div>
          </Alert>

          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">
                  Student Scholarships & Fee Concessions
                </CardTitle>
                <CardDescription className="text-xs">
                  Apply percentage or fixed PKR waivers on full fees or specific
                  fee heads.
                </CardDescription>
              </div>

              <Dialog
                open={schOpen}
                onOpenChange={(next) => {
                  setSchOpen(next);
                  if (next) setSchSession((s) => s + 1);
                }}
              >
                <DialogTrigger asChild>
                  <Button size="sm" disabled={data.students.length === 0}>
                    <Plus className="h-4 w-4" />
                    Assign Scholarship
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Assign Student Scholarship</DialogTitle>
                    <DialogDescription>
                      Automatically deducted when generating future monthly fee
                      challans.
                    </DialogDescription>
                  </DialogHeader>
                  <AddScholarshipFormBody
                    key={schSession}
                    slug={slug}
                    data={data}
                    onCancel={closeSch}
                    onSucceeded={closeSch}
                  />
                </DialogContent>
              </Dialog>
            </CardHeader>
            <CardContent>
              {data.scholarships.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No individual student scholarships assigned yet.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Student</TableHead>
                      <TableHead>Title</TableHead>
                      <TableHead>Concession</TableHead>
                      <TableHead>Scope</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.scholarships.map((sc) => (
                      <TableRow key={sc.id}>
                        <TableCell className="text-xs">
                          <div className="font-medium">{sc.studentName}</div>
                          <div className="text-muted-foreground">
                            {sc.admissionNo} • {sc.className}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs font-medium">
                          {sc.title}
                        </TableCell>
                        <TableCell className="font-mono text-xs font-semibold text-emerald-700">
                          {sc.discount_mode === "percent"
                            ? `${sc.discount_value}%`
                            : formatPKR(sc.discount_value)}
                        </TableCell>
                        <TableCell className="text-xs">
                          {sc.feeHeadName ?? "All Fee Heads"}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={sc.is_active ? "success" : "secondary"}
                          >
                            {sc.is_active ? "Active" : "Paused"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              handleToggleScholarship(sc.id, !sc.is_active)
                            }
                          >
                            {sc.is_active ? "Pause" : "Activate"}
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

        <TabsContent value="gateways" className="grid gap-4 lg:grid-cols-2">
          {data.gateways.map((gw) => (
            <GatewayConfigCard
              key={gw.provider}
              slug={slug}
              gw={gw}
              canEdit={role === "school_admin"}
            />
          ))}
        </TabsContent>
      </Tabs>
    </div>
  );
}

