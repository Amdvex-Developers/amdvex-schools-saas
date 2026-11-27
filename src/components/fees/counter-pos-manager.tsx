"use client";

import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { TenantLink } from "@/components/tenant/tenant-link";
import {
  Banknote,
  Barcode,
  CheckCircle2,
  CreditCard,
  FileSpreadsheet,
  Printer,
  Receipt,
  Search,
  Settings,
  XCircle,
} from "lucide-react";
import {
  ChallanPreviewDialog,
  PaymentReceiptDialog,
  VOUCHER_STATUS_BADGE,
} from "@/components/fees/challan-preview-dialog";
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
  collectCashPaymentAction,
  reviewPendingPaymentAction,
  type FeesActionState,
} from "@/lib/fees/actions";
import { renderCode128SvgDataUri } from "@/lib/fees/barcode";
import type {
  AccountantWorkspaceData,
  FeePaymentJoinedRow,
  FeeVoucherFullRow,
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

function CounterCheckoutPanel({
  slug,
  voucher,
  onClear,
  onPrintChallan,
  onPaymentCompleted,
}: {
  slug: string;
  voucher: FeeVoucherFullRow;
  onClear: () => void;
  onPrintChallan: (v: FeeVoucherFullRow) => void;
  onPaymentCompleted: (receiptCode?: string) => void;
}) {
  const [amountInput, setAmountInput] = useState(
    String(voucher.remainingDuePkr)
  );

  const boundAction = collectCashPaymentAction.bind(null, slug);
  const { formRef, state, pending, handleSubmit } = usePreservedAction(
    boundAction,
    INITIAL_STATE
  );

  useEffect(() => {
    if (state.success && state.createdCode) {
      const code = state.createdCode;
      const timer = setTimeout(() => onPaymentCompleted(code), 350);
      return () => clearTimeout(timer);
    }
  }, [state.success, state.createdCode, onPaymentCompleted]);

  const { svg } = renderCode128SvgDataUri(voucher.barcode_value, {
    height: 32,
  });

  return (
    <Card className="border-primary/40">
      <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <CardTitle className="flex flex-wrap items-center gap-2 text-base">
            <span className="font-mono">{voucher.challan_no}</span>
            <span>— {voucher.studentName}</span>
            <Badge variant={VOUCHER_STATUS_BADGE[voucher.status]}>
              {VOUCHER_STATUS_LABELS[voucher.status]}
            </Badge>
          </CardTitle>
          <CardDescription className="text-xs">
            {voucher.admissionNo} • {voucher.className} • S/O{" "}
            {voucher.fatherName} ({formatBillingMonthLabel(voucher.billing_month)})
          </CardDescription>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onPrintChallan(voucher)}
          >
            <Printer className="h-3.5 w-3.5" />
            Print Challan
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={onClear}>
            Clear
          </Button>
        </div>
      </CardHeader>

      <CardContent className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-3">
          <div className="rounded-lg border border-border bg-secondary/20 p-3 text-xs space-y-1">
            {voucher.items.map((item) => (
              <div key={item.id} className="flex justify-between">
                <span>{item.description}</span>
                <span className="font-mono">{formatPKR(item.amount_pkr)}</span>
              </div>
            ))}
            {voucher.discount_pkr > 0 ? (
              <div className="flex justify-between text-emerald-700">
                <span>Discounts & Sibling Concession</span>
                <span className="font-mono">
                  - {formatPKR(voucher.discount_pkr)}
                </span>
              </div>
            ) : null}
            {voucher.arrears_pkr > 0 ? (
              <div className="flex justify-between text-amber-700">
                <span>Carried-Forward Arrears</span>
                <span className="font-mono">
                  {formatPKR(voucher.arrears_pkr)}
                </span>
              </div>
            ) : null}
            {voucher.late_fee_pkr > 0 ? (
              <div className="flex justify-between text-rose-700">
                <span>Late Fee</span>
                <span className="font-mono">
                  {formatPKR(voucher.late_fee_pkr)}
                </span>
              </div>
            ) : null}
            {voucher.paid_amount_pkr > 0 ? (
              <div className="flex justify-between text-muted-foreground">
                <span>Already Collected</span>
                <span className="font-mono">
                  - {formatPKR(voucher.paid_amount_pkr)}
                </span>
              </div>
            ) : null}
            <div className="flex justify-between border-t border-border pt-1.5 text-sm font-bold">
              <span>Remaining Due</span>
              <span className="font-mono text-primary">
                {formatPKR(voucher.remainingDuePkr)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-lg border border-border p-2.5">
            <div
              className="h-8 w-40 shrink-0 [&>svg]:h-full [&>svg]:w-full"
              dangerouslySetInnerHTML={{ __html: svg }}
            />
            <div className="text-[11px] text-muted-foreground">
              <p className="font-mono font-medium text-foreground">
                {voucher.barcode_value}
              </p>
              <p>Due Date: {voucher.due_date}</p>
            </div>
          </div>
        </div>

        <div>
          {voucher.remainingDuePkr <= 0 || voucher.status === "cancelled" ? (
            <Alert variant="info" className="text-xs">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <div>
                <strong>No Remaining Balance:</strong> This challan is currently{" "}
                <strong>{VOUCHER_STATUS_LABELS[voucher.status]}</strong>. View
                payments ledger below to print any past receipt.
              </div>
            </Alert>
          ) : (
            <form ref={formRef} onSubmit={handleSubmit} className="space-y-3">
              <SchoolActionFeedback state={state} />
              <input type="hidden" name="voucherId" value={voucher.id} />

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="pos-amount">
                    Collect Amount (PKR) — Partial Allowed
                  </Label>
                  <Input
                    id="pos-amount"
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

                <div className="space-y-1.5">
                  <Label htmlFor="pos-method">Payment Method</Label>
                  <Select id="pos-method" name="paymentMethod" defaultValue="cash">
                    <option value="cash">Counter Cash</option>
                    <option value="bank_transfer">Bank Deposit / IBFT</option>
                    <option value="jazzcash">JazzCash Counter</option>
                    <option value="easypaisa">EasyPaisa Counter</option>
                  </Select>
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="pos-ref">
                    Slip / Reference Note (Optional)
                  </Label>
                  <Input
                    id="pos-ref"
                    name="referenceNote"
                    placeholder="Cash paid by guardian / Bank deposit slip #"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setAmountInput(String(voucher.remainingDuePkr))
                  }
                >
                  Full ({formatPKR(voucher.remainingDuePkr)})
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setAmountInput(
                      String(Math.max(1, Math.floor(voucher.remainingDuePkr / 2)))
                    )
                  }
                >
                  50% Partial
                </Button>
                <Button type="submit" disabled={pending} className="ml-auto">
                  <Receipt className="h-4 w-4" />
                  {pending ? "Posting..." : "Post Cash Receipt"}
                </Button>
              </div>
            </form>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export function CounterPosManager({
  slug,
  tenant,
  data,
  initialScan = "",
}: {
  slug: string;
  tenant: Tenant;
  data: AccountantWorkspaceData;
  initialScan?: string;
}) {
  const [scanInput, setScanInput] = useState(initialScan);
  const [selectedVoucherId, setSelectedVoucherId] = useState<string | null>(
    () => {
      if (!initialScan) return null;
      const q = initialScan.trim().toLowerCase();
      return (
        data.vouchers.find(
          (v) =>
            v.barcode_value.toLowerCase() === q ||
            v.challan_no.toLowerCase() === q
        )?.id ?? null
      );
    }
  );
  const [previewVoucher, setPreviewVoucher] =
    useState<FeeVoucherFullRow | null>(null);
  const [previewReceipt, setPreviewReceipt] =
    useState<FeePaymentJoinedRow | null>(null);
  const [reviewState, setReviewState] = useState<FeesActionState>({});
  const [reviewingId, setReviewingId] = useState<string | null>(null);

  useLayoutEffect(() => {
    return () => {
      setPreviewVoucher(null);
      setPreviewReceipt(null);
    };
  }, []);

  const selectedVoucher = useMemo(
    () => data.vouchers.find((v) => v.id === selectedVoucherId) ?? null,
    [data.vouchers, selectedVoucherId]
  );

  const matchingOpenVouchers = useMemo(() => {
    const q = scanInput.trim().toLowerCase();
    const candidates = data.vouchers.filter((v) => v.status !== "cancelled");
    if (!q) {
      return candidates
        .filter((v) => v.remainingDuePkr > 0)
        .slice(0, 10);
    }
    return candidates
      .filter(
        (v) =>
          v.barcode_value.toLowerCase().includes(q) ||
          v.challan_no.toLowerCase().includes(q) ||
          v.studentName.toLowerCase().includes(q) ||
          v.admissionNo.toLowerCase().includes(q) ||
          v.fatherName.toLowerCase().includes(q) ||
          v.fatherCnic.toLowerCase().includes(q)
      )
      .slice(0, 15);
  }, [data.vouchers, scanInput]);

  const handleBarcodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = scanInput.trim().toLowerCase();
    if (!q) return;
    const exact = data.vouchers.find(
      (v) =>
        v.barcode_value.toLowerCase() === q || v.challan_no.toLowerCase() === q
    );
    if (exact) {
      setSelectedVoucherId(exact.id);
    } else if (matchingOpenVouchers.length === 1) {
      setSelectedVoucherId(matchingOpenVouchers[0]!.id);
    }
  };

  async function handleReviewDecision(
    paymentId: string,
    decision: "approve" | "reject"
  ) {
    setReviewingId(paymentId);
    const fd = new FormData();
    fd.set("paymentId", paymentId);
    fd.set("decision", decision);
    const res = await reviewPendingPaymentAction(slug, {}, fd);
    setReviewState(res);
    setReviewingId(null);
  }

  return (
    <div className="space-y-6">
      {/* KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2 text-xs">
              <Banknote className="h-4 w-4 text-primary" />
              Today&apos;s Collection
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {formatPKR(data.metrics.todayCollectedPkr)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Month total: {formatPKR(data.metrics.monthCollectedPkr)}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2 text-xs">
              <FileSpreadsheet className="h-4 w-4 text-primary" />
              Pending Receivables
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums text-amber-700">
              {formatPKR(data.metrics.totalReceivablesPkr)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Across {data.metrics.openVouchersCount} open challan(s)
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2 text-xs">
              <CreditCard className="h-4 w-4 text-primary" />
              Online Approvals Queue
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {data.metrics.pendingOnlineApprovalsCount}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            JazzCash / EasyPaisa / IBFT proofs
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2 text-xs">
              <Settings className="h-4 w-4 text-primary" />
              Fee Setup & Challans
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-2">
            <Button asChild size="sm" variant="outline">
              <TenantLink href="/accountant/challans">All Challans</TenantLink>
            </Button>
            <Button asChild size="sm" variant="outline">
              <TenantLink href="/accountant/structures">Fee Setup</TenantLink>
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Scanner / Search Bar */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Barcode className="h-4 w-4 text-primary" />
            Counter Barcode Scanner & Student Lookup
          </CardTitle>
          <CardDescription className="text-xs">
            Scan printed challan Code 128 barcode, or search by Challan #,
            Student Name, Admission #, or Father CNIC.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            onSubmit={handleBarcodeSubmit}
            className="flex flex-col gap-2 sm:flex-row"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input
                value={scanInput}
                onChange={(e) => setScanInput(e.target.value)}
                placeholder="Scan barcode (e.g. AMD-...) or search CHL-2026-..., student, ADM-..."
                className="pl-9 font-mono text-sm"
                aria-label="Scan barcode or search fee challan"
              />
            </div>
            <Button type="submit" variant="secondary">
              <Barcode className="h-4 w-4" />
              Load Challan
            </Button>
          </form>

          {matchingOpenVouchers.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              {data.vouchers.length === 0
                ? "No challans generated yet. Open Fee Challans to generate monthly bills."
                : "No challan matched your search."}
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Challan & Barcode</TableHead>
                  <TableHead>Student</TableHead>
                  <TableHead>Month</TableHead>
                  <TableHead>Balance Due</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {matchingOpenVouchers.map((v) => (
                  <TableRow
                    key={v.id}
                    className={
                      selectedVoucherId === v.id ? "bg-primary/5" : undefined
                    }
                  >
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
                      {formatBillingMonthLabel(v.billing_month)}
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
                          variant={
                            selectedVoucherId === v.id ? "default" : "outline"
                          }
                          onClick={() => setSelectedVoucherId(v.id)}
                        >
                          {v.remainingDuePkr > 0 ? "Collect" : "Inspect"}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setPreviewVoucher(v)}
                        >
                          <Printer className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {selectedVoucher ? (
        <CounterCheckoutPanel
          key={`${selectedVoucher.id}-${selectedVoucher.paid_amount_pkr}`}
          slug={slug}
          voucher={selectedVoucher}
          onClear={() => setSelectedVoucherId(null)}
          onPrintChallan={(v) => setPreviewVoucher(v)}
          onPaymentCompleted={(receiptCode) => {
            if (!receiptCode) return;
            const created = data.payments.find(
              (p) => p.receipt_no === receiptCode
            );
            if (created) setPreviewReceipt(created);
          }}
        />
      ) : null}

      <SchoolActionFeedback state={reviewState} />

      {/* Reconciliation, Receipts & Webhook Logs */}
      <Tabs defaultValue={data.pendingPayments.length > 0 ? "pending" : "receipts"}>
        <TabsList>
          <TabsTrigger value="pending">
            Pending Online Approvals ({data.pendingPayments.length})
          </TabsTrigger>
          <TabsTrigger value="receipts">
            Payment Receipts ({data.payments.length})
          </TabsTrigger>
          <TabsTrigger value="webhooks">
            Webhook Logs ({data.webhookLogs.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="pending">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Parent JazzCash / EasyPaisa / IBFT Verification Queue
              </CardTitle>
              <CardDescription className="text-xs">
                Review transaction IDs submitted from Parent Portal and confirm
                receipts onto student challans.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {data.pendingPayments.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No pending online submissions awaiting verification.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Submission #</TableHead>
                      <TableHead>Student & Challan</TableHead>
                      <TableHead>Channel & TID</TableHead>
                      <TableHead>Amount</TableHead>
                      <TableHead className="text-right">Verify</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.pendingPayments.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell className="font-mono text-xs">
                          {p.receipt_no}
                        </TableCell>
                        <TableCell className="text-xs">
                          <div className="font-medium">{p.studentName}</div>
                          <div className="text-muted-foreground">
                            {p.challanNo} • {p.className}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs">
                          <div>{PAYMENT_METHOD_LABELS[p.payment_method]}</div>
                          <div className="font-mono text-muted-foreground">
                            TID: {p.gateway_txn_ref || "—"}
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-xs font-semibold">
                          {formatPKR(p.amount_pkr)}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-2">
                            <Button
                              size="sm"
                              disabled={reviewingId === p.id}
                              onClick={() =>
                                handleReviewDecision(p.id, "approve")
                              }
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="destructive"
                              disabled={reviewingId === p.id}
                              onClick={() =>
                                handleReviewDecision(p.id, "reject")
                              }
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Reject
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="receipts">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Collected Fee Receipts Ledger
              </CardTitle>
            </CardHeader>
            <CardContent>
              {data.payments.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No fee receipts posted yet.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Receipt #</TableHead>
                      <TableHead>Student & Challan</TableHead>
                      <TableHead>Method</TableHead>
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
                          <div className="text-muted-foreground">
                            {p.challanNo} • {p.paid_at.slice(0, 10)}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs">
                          {PAYMENT_METHOD_LABELS[p.payment_method]}
                          {p.gateway_txn_ref ? (
                            <div className="font-mono text-[11px] text-muted-foreground">
                              {p.gateway_txn_ref}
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
                            <Receipt className="h-3.5 w-3.5" />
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
        </TabsContent>

        <TabsContent value="webhooks">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Signed Gateway Webhook Events
              </CardTitle>
            </CardHeader>
            <CardContent>
              {data.webhookLogs.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No incoming JazzCash or EasyPaisa webhook calls received yet.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Time</TableHead>
                      <TableHead>Provider</TableHead>
                      <TableHead>Txn Ref</TableHead>
                      <TableHead>Signature</TableHead>
                      <TableHead>Outcome</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.webhookLogs.map((log) => (
                      <TableRow key={log.id}>
                        <TableCell className="text-xs">
                          {log.received_at.slice(0, 16).replace("T", " ")}
                        </TableCell>
                        <TableCell className="text-xs uppercase">
                          {log.provider}
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {log.gateway_txn_ref || "—"}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={log.signature_valid ? "success" : "destructive"}
                          >
                            {log.signature_valid ? "HMAC Valid" : "Invalid"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs">
                          {log.processing_status}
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

