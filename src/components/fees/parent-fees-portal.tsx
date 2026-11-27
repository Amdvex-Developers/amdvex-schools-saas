"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import {
  Banknote,
  CalendarCheck,
  CreditCard,
  Download,
  FileCheck2,
  QrCode,
  Receipt,
  Users,
} from "lucide-react";
import { ParentAcademicsSection } from "@/components/academics-ops/parent-academics-section";
import {
  ChallanPreviewDialog,
  PaymentReceiptDialog,
  VOUCHER_STATUS_BADGE,
} from "@/components/fees/challan-preview-dialog";
import type { ParentAcademicsData } from "@/lib/academics-ops/queries";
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
  submitParentPaymentProofAction,
  type FeesActionState,
} from "@/lib/fees/actions";
import type {
  FeePaymentJoinedRow,
  FeeVoucherFullRow,
  ParentFeesData,
} from "@/lib/fees/queries";
import {
  formatBillingMonthLabel,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  VOUCHER_STATUS_LABELS,
} from "@/lib/fees/schemas";
import { formatPKR } from "@/lib/pk-format";
import { usePreservedAction } from "@/lib/use-preserved-action";
import type { Tenant } from "@/types/database";

const INITIAL_STATE: FeesActionState = {};

function SubmitOnlineProofFormBody({
  slug,
  voucher,
  data,
  onCancel,
  onSucceeded,
}: {
  slug: string;
  voucher: FeeVoucherFullRow;
  data: ParentFeesData;
  onCancel: () => void;
  onSucceeded: () => void;
}) {
  const [amountInput, setAmountInput] = useState(
    String(voucher.remainingDuePkr)
  );
  const [method, setMethod] = useState<"jazzcash" | "easypaisa" | "bank_transfer">(
    "jazzcash"
  );

  const boundAction = submitParentPaymentProofAction.bind(null, slug);
  const { formRef, state, pending, handleSubmit } = usePreservedAction(
    boundAction,
    INITIAL_STATE
  );

  useEffect(() => {
    if (state.success) {
      const timer = setTimeout(onSucceeded, 800);
      return () => clearTimeout(timer);
    }
  }, [state.success, onSucceeded]);

  const activeGateways = data.gateways.filter((g) => g.isEnabled);

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="space-y-4">
      <SchoolActionFeedback state={state} />
      <input type="hidden" name="voucherId" value={voucher.id} />

      {activeGateways.length > 0 ? (
        <Alert variant="info" className="text-xs">
          <CreditCard className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <div className="space-y-1">
            <p className="font-semibold">School Digital Wallet Accounts:</p>
            {activeGateways.map((gw) => (
              <p key={gw.provider}>
                <strong>
                  {gw.provider === "jazzcash" ? "JazzCash" : "EasyPaisa"}:
                </strong>{" "}
                {gw.merchantId || "Campus Wallet"}
                {gw.storeId ? ` (${gw.storeId})` : ""}
                {gw.isSandbox ? " [Sandbox]" : ""}
              </p>
            ))}
          </div>
        </Alert>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="pay-method">Payment Channel</Label>
          <Select
            id="pay-method"
            name="paymentMethod"
            value={method}
            onChange={(e) =>
              setMethod(
                e.target.value as "jazzcash" | "easypaisa" | "bank_transfer"
              )
            }
          >
            <option value="jazzcash">JazzCash</option>
            <option value="easypaisa">EasyPaisa</option>
            <option value="bank_transfer">Bank Transfer / IBFT</option>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="pay-amount">Amount Paid (PKR)</Label>
          <Input
            id="pay-amount"
            name="amountPkr"
            type="number"
            min={1}
            max={voucher.remainingDuePkr}
            step="1"
            value={amountInput}
            onChange={(e) => setAmountInput(e.target.value)}
            required
          />
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="pay-tid">Transaction ID / TID</Label>
          <Input
            id="pay-tid"
            name="gatewayTxnRef"
            placeholder="e.g. JC-20261125-88421"
            required
          />
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="pay-note">Sender Mobile / Note (Optional)</Label>
          <Input
            id="pay-note"
            name="senderNote"
            placeholder="Sent from 0300-1234567"
          />
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={pending || !data.serviceRoleConfigured}
        >
          {pending ? "Submitting..." : "Submit Payment Proof"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function ParentFeesPortal({
  slug,
  tenant,
  data,
  academics,
}: {
  slug: string;
  tenant: Tenant;
  data: ParentFeesData;
  academics: ParentAcademicsData;
}) {
  const [selectedStudentId, setSelectedStudentId] = useState("all");
  const [previewVoucher, setPreviewVoucher] =
    useState<FeeVoucherFullRow | null>(null);
  const [payingVoucher, setPayingVoucher] = useState<FeeVoucherFullRow | null>(
    null
  );
  const [paySession, setPaySession] = useState(0);
  const [previewReceipt, setPreviewReceipt] =
    useState<FeePaymentJoinedRow | null>(null);

  useLayoutEffect(() => {
    return () => {
      setPreviewVoucher(null);
      setPayingVoucher(null);
      setPreviewReceipt(null);
    };
  }, []);

  const closePay = useCallback(() => setPayingVoucher(null), []);

  const filteredVouchers = useMemo(() => {
    if (selectedStudentId === "all") return data.vouchers;
    return data.vouchers.filter((v) => v.student_id === selectedStudentId);
  }, [data.vouchers, selectedStudentId]);

  const primaryFamily = data.families[0] ?? null;

  return (
    <div className="space-y-6">
      {/* KPI Summary & Step 5 Placeholders */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2 text-xs">
              <Users className="h-4 w-4 text-primary" />
              Linked Siblings
            </CardDescription>
            <CardTitle className="text-xl">
              {data.students.length} Child
              {data.students.length === 1 ? "" : "ren"}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {primaryFamily
              ? `Household ${primaryFamily.family_code} (${primaryFamily.sibling_discount_percent}% sibling discount)`
              : "No household linked to this account yet."}
          </CardContent>
        </Card>

        <Card id="fees">
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2 text-xs">
              <Banknote className="h-4 w-4 text-primary" />
              Pending Fee Challans
            </CardDescription>
            <CardTitle className="text-xl tabular-nums text-amber-700">
              {formatPKR(data.pendingTotalPkr)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Paid this month: {formatPKR(data.paidThisMonthPkr)}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2 text-xs">
              <CalendarCheck className="h-4 w-4 text-primary" />
              Attendance Summary
            </CardDescription>
            <CardTitle className="text-xl tabular-nums">
              {academics.attendanceSummary.percentage !== null
                ? `${academics.attendanceSummary.percentage}%`
                : "—"}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {academics.attendanceSummary.totalDays > 0
              ? `${academics.attendanceSummary.presentDays} present • ${academics.attendanceSummary.absentDays} absent (${academics.attendanceSummary.totalDays} days)`
              : "No daily attendance recorded yet."}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2 text-xs">
              <FileCheck2 className="h-4 w-4 text-primary" />
              Result Cards & Date Sheet
            </CardDescription>
            <CardTitle className="text-xl tabular-nums">
              {academics.resultSummaries.length} Result Card
              {academics.resultSummaries.length === 1 ? "" : "s"}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {academics.timetableSlots.length} timetable periods •{" "}
            {academics.dateSheetEntries.length} exam papers
          </CardContent>
        </Card>
      </div>

      {/* Sibling Filter Chips */}
      {data.students.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">
            Filter by Child:
          </span>
          <Button
            type="button"
            size="sm"
            variant={selectedStudentId === "all" ? "default" : "outline"}
            onClick={() => setSelectedStudentId("all")}
          >
            All Children ({data.students.length})
          </Button>
          {data.students.map((st) => (
            <Button
              key={st.id}
              type="button"
              size="sm"
              variant={selectedStudentId === st.id ? "default" : "outline"}
              onClick={() => setSelectedStudentId(st.id)}
            >
              {st.full_name} ({st.className})
            </Button>
          ))}
        </div>
      ) : null}

      {/* Challans Table */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <CreditCard className="h-4 w-4 text-primary" />
            Monthly Fee Challans ({filteredVouchers.length})
          </CardTitle>
          <CardDescription className="text-xs">
            Download barcoded PDF challans or submit JazzCash / EasyPaisa / Bank
            IBFT transaction references online.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {filteredVouchers.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              No fee challans have been issued yet for your family.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Challan #</TableHead>
                  <TableHead>Student</TableHead>
                  <TableHead>Month & Due</TableHead>
                  <TableHead>Total</TableHead>
                  <TableHead>Remaining</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredVouchers.map((v) => (
                  <TableRow key={v.id}>
                    <TableCell className="font-mono text-xs font-semibold">
                      {v.challan_no}
                    </TableCell>
                    <TableCell className="text-xs">
                      <div className="font-medium">{v.studentName}</div>
                      <div className="text-muted-foreground">{v.className}</div>
                    </TableCell>
                    <TableCell className="text-xs">
                      <div>{formatBillingMonthLabel(v.billing_month)}</div>
                      <div className="text-muted-foreground">
                        Due {v.due_date}
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {formatPKR(v.total_payable_pkr)}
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
                          View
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
                          <Button
                            size="sm"
                            onClick={() => {
                              setPayingVoucher(v);
                              setPaySession((s) => s + 1);
                            }}
                          >
                            Pay Online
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

      {/* Payment Receipts History */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Receipt className="h-4 w-4 text-primary" />
            Submitted Payments & Official Receipts ({data.payments.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {data.payments.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No online or cash fee receipts recorded yet.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Receipt #</TableHead>
                  <TableHead>Student & Challan</TableHead>
                  <TableHead>Channel & TID</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Slip</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.payments.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="font-mono text-xs">
                      {p.receipt_no}
                    </TableCell>
                    <TableCell className="text-xs">
                      <div className="font-medium">{p.studentName}</div>
                      <div className="text-muted-foreground">{p.challanNo}</div>
                    </TableCell>
                    <TableCell className="text-xs">
                      <div>{PAYMENT_METHOD_LABELS[p.payment_method]}</div>
                      {p.gateway_txn_ref ? (
                        <div className="font-mono text-[11px] text-muted-foreground">
                          TID: {p.gateway_txn_ref}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell className="font-mono text-xs font-semibold">
                      {formatPKR(p.amount_pkr)}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          p.status === "verified"
                            ? "success"
                            : p.status === "pending"
                              ? "warning"
                              : "destructive"
                        }
                      >
                        {PAYMENT_STATUS_LABELS[p.status]}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setPreviewReceipt(p)}
                      >
                        Receipt
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <ParentAcademicsSection
        tenant={tenant}
        academics={academics}
        selectedStudentId={selectedStudentId}
      />

      <Dialog
        open={Boolean(payingVoucher)}
        onOpenChange={(next) => {
          if (!next) setPayingVoucher(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Pay Challan Online — {payingVoucher?.challan_no}
            </DialogTitle>
            <DialogDescription>
              Submit your JazzCash, EasyPaisa, or Bank IBFT transaction ID for{" "}
              {payingVoucher?.studentName} (Due:{" "}
              {payingVoucher ? formatPKR(payingVoucher.remainingDuePkr) : "—"}).
            </DialogDescription>
          </DialogHeader>
          {payingVoucher ? (
            <SubmitOnlineProofFormBody
              key={`${payingVoucher.id}-${paySession}`}
              slug={slug}
              voucher={payingVoucher}
              data={data}
              onCancel={closePay}
              onSucceeded={closePay}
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

      <PaymentReceiptDialog
        payment={previewReceipt}
        tenant={tenant}
        open={Boolean(previewReceipt)}
        onOpenChange={(next) => {
          if (!next) setPreviewReceipt(null);
        }}
      />
    </div>
  );
}

