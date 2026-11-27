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
  Banknote,
  CalendarPlus,
  Download,
  Pencil,
  QrCode,
  Search,
  Trash2,
} from "lucide-react";
import {
  ChallanPreviewDialog,
  VOUCHER_STATUS_BADGE,
} from "@/components/fees/challan-preview-dialog";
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
import {
  applyVoucherAdjustmentAction,
  cancelVoucherAction,
  generateMonthlyChallansAction,
  type FeesActionState,
} from "@/lib/fees/actions";
import type {
  AccountantWorkspaceData,
  FeeVoucherFullRow,
} from "@/lib/fees/queries";
import {
  formatBillingMonthLabel,
  VOUCHER_STATUS_LABELS,
} from "@/lib/fees/schemas";
import { formatPKR } from "@/lib/pk-format";
import { usePreservedAction } from "@/lib/use-preserved-action";
import type { Tenant } from "@/types/database";

const INITIAL_STATE: FeesActionState = {};

function GenerateChallansFormBody({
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
  const [scope, setScope] = useState<"all" | "class" | "student">("all");
  const defaultYearId =
    data.years.find((y) => y.is_current)?.id ?? data.years[0]?.id ?? "";
  const currentMonth = new Date().toISOString().slice(0, 7);

  const boundAction = generateMonthlyChallansAction.bind(null, slug);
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

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="gen-year">Academic Year</Label>
          <Select
            id="gen-year"
            name="academicYearId"
            defaultValue={defaultYearId}
            required
          >
            {data.years.length === 0 ? (
              <option value="">Create Academic Year first</option>
            ) : (
              data.years.map((yr) => (
                <option key={yr.id} value={yr.id}>
                  {yr.name}
                  {yr.is_current ? " (Current)" : ""}
                </option>
              ))
            )}
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="gen-month">Billing Month</Label>
          <Input
            id="gen-month"
            name="billingMonth"
            type="month"
            defaultValue={currentMonth}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="gen-scope">Target Scope</Label>
          <Select
            id="gen-scope"
            name="scope"
            value={scope}
            onChange={(e) =>
              setScope(e.target.value as "all" | "class" | "student")
            }
          >
            <option value="all">All Active Students</option>
            <option value="class">Single Class</option>
            <option value="student">Single Student</option>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="gen-due">Due Date Override (Optional)</Label>
          <Input id="gen-due" name="dueDateOverride" type="date" />
        </div>

        {scope === "class" ? (
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="gen-classId">Class</Label>
            <Select id="gen-classId" name="classId" defaultValue="">
              <option value="">Select class</option>
              {data.classes.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.name}
                </option>
              ))}
            </Select>
          </div>
        ) : null}

        {scope === "student" ? (
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="gen-studentId">Student</Label>
            <Select id="gen-studentId" name="studentId" defaultValue="">
              <option value="">Select active student</option>
              {data.students
                .filter((s) => s.status === "active")
                .map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.full_name} ({st.admission_no} — {st.className})
                  </option>
                ))}
            </Select>
          </div>
        ) : null}
      </div>

      <div className="space-y-2 rounded-lg border border-border p-3 text-xs">
        <p className="font-semibold text-foreground">
          Include Fee Structure Frequencies:
        </p>
        <div className="flex flex-wrap gap-4">
          <label className="flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              name="includeFrequencies"
              value="monthly"
              defaultChecked
              className="h-4 w-4 accent-primary"
            />
            Monthly
          </label>
          <label className="flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              name="includeFrequencies"
              value="annual"
              className="h-4 w-4 accent-primary"
            />
            Annual
          </label>
          <label className="flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              name="includeFrequencies"
              value="exam"
              className="h-4 w-4 accent-primary"
            />
            Examination
          </label>
          <label className="flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              name="includeFrequencies"
              value="one_time"
              className="h-4 w-4 accent-primary"
            />
            One-Time / Admission
          </label>
        </div>

        <label className="mt-2 flex cursor-pointer items-center gap-2 pt-2 font-medium text-foreground border-t border-border">
          <input
            type="checkbox"
            name="carryForwardArrears"
            defaultChecked
            className="h-4 w-4 accent-primary"
          />
          Roll forward unpaid prior-month challan balances into arrears
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="gen-notes">Batch Note (Optional)</Label>
          <Input
            id="gen-notes"
            name="notes"
            placeholder="Regular monthly tuition billing"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="gen-notify">Parent WhatsApp / SMS Alert</Label>
          <Select id="gen-notify" name="notifyChannel" defaultValue="auto">
            <option value="auto">Auto-Send via School WhatsApp</option>
            <option value="whatsapp">Force WhatsApp Alert</option>
            <option value="sms">Branded SMS Alert</option>
            <option value="none">Do Not Send Alert</option>
          </Select>
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={pending || data.structures.length === 0}
        >
          {pending ? "Generating..." : "Generate Barcoded Challans"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function AdjustVoucherFormBody({
  slug,
  voucher,
  onCancel,
  onSucceeded,
}: {
  slug: string;
  voucher: FeeVoucherFullRow;
  onCancel: () => void;
  onSucceeded: () => void;
}) {
  const boundAction = applyVoucherAdjustmentAction.bind(null, slug);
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
      <input type="hidden" name="voucherId" value={voucher.id} />

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="adj-late">Late Fee (PKR)</Label>
          <Input
            id="adj-late"
            name="lateFeePkr"
            type="number"
            min={0}
            step="1"
            defaultValue={voucher.late_fee_pkr}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="adj-writeoff">Write-Off / Waiver (PKR)</Label>
          <Input
            id="adj-writeoff"
            name="writeOffPkr"
            type="number"
            min={0}
            step="1"
            defaultValue={voucher.write_off_pkr}
          />
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="adj-due">Due Date</Label>
          <Input
            id="adj-due"
            name="dueDate"
            type="date"
            defaultValue={voucher.due_date}
            required
          />
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="adj-notes">Remarks</Label>
          <Input
            id="adj-notes"
            name="notes"
            defaultValue={voucher.notes ?? ""}
            placeholder="Late fee waived by Principal"
          />
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Updating..." : "Save Adjustment"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function ChallansManager({
  slug,
  tenant,
  data,
}: {
  slug: string;
  tenant: Tenant;
  data: AccountantWorkspaceData;
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [genOpen, setGenOpen] = useState(false);
  const [genSession, setGenSession] = useState(0);
  const [adjustVoucher, setAdjustVoucher] =
    useState<FeeVoucherFullRow | null>(null);
  const [adjustSession, setAdjustSession] = useState(0);
  const [previewVoucher, setPreviewVoucher] =
    useState<FeeVoucherFullRow | null>(null);
  const [actionState, setActionState] = useState<FeesActionState>({});
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  useLayoutEffect(() => {
    return () => {
      setGenOpen(false);
      setAdjustVoucher(null);
      setPreviewVoucher(null);
    };
  }, []);

  const closeGen = useCallback(() => setGenOpen(false), []);
  const closeAdjust = useCallback(() => setAdjustVoucher(null), []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.vouchers.filter((v) => {
      if (statusFilter !== "all" && v.status !== statusFilter) return false;
      if (!q) return true;
      return (
        v.challan_no.toLowerCase().includes(q) ||
        v.barcode_value.toLowerCase().includes(q) ||
        v.studentName.toLowerCase().includes(q) ||
        v.admissionNo.toLowerCase().includes(q) ||
        v.fatherName.toLowerCase().includes(q)
      );
    });
  }, [data.vouchers, search, statusFilter]);

  async function handleCancel(voucherId: string) {
    setCancellingId(voucherId);
    const res = await cancelVoucherAction(slug, voucherId);
    setActionState(res);
    setCancellingId(null);
  }

  return (
    <div className="space-y-6">
      <SchoolActionFeedback state={actionState} />

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base">
              Barcoded Fee Challans Ledger ({data.vouchers.length})
            </CardTitle>
            <CardDescription className="text-xs">
              Monthly fee billing automatically applies household sibling
              discounts, student scholarships, and optional arrears rollovers.
            </CardDescription>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <TenantLink href="/admin/communications">Fee Alerts Queue</TenantLink>
            </Button>
            <Button asChild variant="outline" size="sm">
              <TenantLink href="/accountant">Counter Cash POS</TenantLink>
            </Button>

            <Dialog
              open={genOpen}
              onOpenChange={(next) => {
                setGenOpen(next);
                if (next) setGenSession((s) => s + 1);
              }}
            >
              <DialogTrigger asChild>
                <Button size="sm">
                  <CalendarPlus className="h-4 w-4" />
                  Generate Monthly Challans
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-xl">
                <DialogHeader>
                  <DialogTitle>Generate Barcoded Monthly Challans</DialogTitle>
                  <DialogDescription>
                    Computes net payable fees using class structures, kinship
                    discounts, scholarships, and prior unpaid arrears.
                  </DialogDescription>
                </DialogHeader>
                <GenerateChallansFormBody
                  key={genSession}
                  slug={slug}
                  data={data}
                  onCancel={closeGen}
                  onSucceeded={closeGen}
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
                placeholder="Search Challan #, Barcode, Student, or Father Name..."
                className="pl-9"
              />
            </div>

            <Select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="sm:w-48"
            >
              <option value="all">All Statuses</option>
              <option value="unpaid">Unpaid</option>
              <option value="partial">Partially Paid</option>
              <option value="overdue">Overdue</option>
              <option value="paid">Paid</option>
              <option value="cancelled">Cancelled</option>
            </Select>
          </div>

          {filtered.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              {data.structures.length === 0
                ? "Define class fee structures in Fee Setup before generating monthly challans."
                : "No challans match your current filter."}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Challan & Barcode</TableHead>
                  <TableHead>Student & Class</TableHead>
                  <TableHead>Month & Due</TableHead>
                  <TableHead>Breakdown</TableHead>
                  <TableHead>Remaining</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((v) => (
                  <TableRow key={v.id}>
                    <TableCell className="text-xs">
                      <div className="font-mono font-semibold">
                        {v.challan_no}
                      </div>
                      <div className="font-mono text-[11px] text-muted-foreground">
                        {v.barcode_value}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs">
                      <div className="font-medium">{v.studentName}</div>
                      <div className="text-muted-foreground">
                        {v.className} • {v.admissionNo}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs">
                      <div>{formatBillingMonthLabel(v.billing_month)}</div>
                      <div className="text-muted-foreground">
                        Due: {v.due_date}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      <div>Gross {formatPKR(v.subtotal_pkr)}</div>
                      {v.discount_pkr > 0 ? (
                        <div className="text-emerald-700">
                          Disc -{formatPKR(v.discount_pkr)}
                        </div>
                      ) : null}
                      {v.arrears_pkr > 0 ? (
                        <div className="text-amber-700">
                          Arr +{formatPKR(v.arrears_pkr)}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell className="font-mono text-xs font-semibold">
                      {formatPKR(v.remainingDuePkr)}
                    </TableCell>
                    <TableCell>
                      <Badge variant={VOUCHER_STATUS_BADGE[v.status]}>
                        {VOUCHER_STATUS_LABELS[v.status]}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setPreviewVoucher(v)}
                        >
                          <QrCode className="h-3.5 w-3.5" />
                          Challan
                        </Button>
                        <Button asChild size="sm" variant="outline">
                          <a
                            href={`/api/challans/${v.id}/pdf?download=1`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <Download className="h-3.5 w-3.5" />
                            PDF
                          </a>
                        </Button>
                        {v.status !== "cancelled" && v.remainingDuePkr > 0 ? (
                          <Button asChild size="sm" variant="secondary">
                            <TenantLink href={`/accountant?scan=${encodeURIComponent(v.challan_no)}`}>
                              <Banknote className="h-3.5 w-3.5" />
                              POS
                            </TenantLink>
                          </Button>
                        ) : null}
                        {v.status !== "cancelled" ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setAdjustVoucher(v);
                              setAdjustSession((s) => s + 1);
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                        ) : null}
                        {v.status !== "cancelled" && v.paid_amount_pkr === 0 ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={cancellingId === v.id}
                            onClick={() => handleCancel(v.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-destructive" />
                          </Button>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={Boolean(adjustVoucher)}
        onOpenChange={(next) => {
          if (!next) setAdjustVoucher(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Adjust Challan — {adjustVoucher?.challan_no}
            </DialogTitle>
            <DialogDescription>
              Apply late fee surcharge, Principal write-off / waiver, or extend
              due date for {adjustVoucher?.studentName}.
            </DialogDescription>
          </DialogHeader>
          {adjustVoucher ? (
            <AdjustVoucherFormBody
              key={`${adjustVoucher.id}-${adjustSession}`}
              slug={slug}
              voucher={adjustVoucher}
              onCancel={closeAdjust}
              onSucceeded={closeAdjust}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <ChallanPreviewDialog
        voucher={previewVoucher}
        tenant={tenant}
        open={Boolean(previewVoucher)}
        onOpenChange={(next) => {
          if (!next) setPreviewVoucher(null);
        }}
      />
    </div>
  );
}

