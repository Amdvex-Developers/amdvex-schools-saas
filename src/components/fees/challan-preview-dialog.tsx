"use client";

import { Download, Printer, Receipt } from "lucide-react";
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
import { renderCode128SvgDataUri } from "@/lib/fees/barcode";
import type {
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
import type { Tenant, VoucherStatus } from "@/types/database";

export const VOUCHER_STATUS_BADGE: Record<
  VoucherStatus,
  "default" | "secondary" | "outline" | "success" | "warning" | "destructive"
> = {
  unpaid: "warning",
  partial: "default",
  paid: "success",
  overdue: "destructive",
  cancelled: "secondary",
};

export function ChallanPreviewDialog({
  voucher,
  tenant,
  open,
  onOpenChange,
}: {
  voucher: FeeVoucherFullRow | null;
  tenant: Pick<
    Tenant,
    "name" | "city" | "province" | "address" | "phone" | "primary_color"
  >;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  if (!voucher) return null;

  const { svg } = renderCode128SvgDataUri(voucher.barcode_value, {
    height: 44,
  });
  const monthLabel = formatBillingMonthLabel(voucher.billing_month);
  const copies = ["SCHOOL / BANK COPY", "PARENT / STUDENT COPY"] as const;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader className="print:hidden">
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <span className="font-mono">{voucher.challan_no}</span>
            <span>— {voucher.studentName}</span>
            <Badge variant={VOUCHER_STATUS_BADGE[voucher.status]}>
              {VOUCHER_STATUS_LABELS[voucher.status]}
            </Badge>
          </DialogTitle>
          <DialogDescription>
            Dual-copy Pakistani Fee Challan with Code 128 barcode for counter
            scanning or A4 printing.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {copies.map((copyLabel) => (
            <div
              key={copyLabel}
              className="rounded-xl border-2 bg-white p-4 text-slate-900 shadow-2xs"
              style={{ borderColor: tenant.primary_color || "#0f766e" }}
            >
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 pb-2.5">
                <div>
                  <h3
                    className="text-sm font-bold uppercase tracking-wide"
                    style={{ color: tenant.primary_color || "#0f766e" }}
                  >
                    {tenant.name}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {[
                      tenant.address,
                      `${tenant.city}, ${tenant.province}`,
                      tenant.phone,
                    ]
                      .filter(Boolean)
                      .join(" • ")}
                  </p>
                </div>
                <span
                  className="rounded px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white"
                  style={{
                    backgroundColor: tenant.primary_color || "#0f766e",
                  }}
                >
                  {copyLabel}
                </span>
              </div>

              <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
                <div className="space-y-0.5">
                  <p>
                    <span className="text-slate-500">Challan #:</span>{" "}
                    <strong className="font-mono">{voucher.challan_no}</strong>
                  </p>
                  <p>
                    <span className="text-slate-500">Student:</span>{" "}
                    <strong>{voucher.studentName}</strong> ({voucher.admissionNo})
                  </p>
                  <p>
                    <span className="text-slate-500">Class:</span>{" "}
                    {voucher.className}
                    {voucher.sectionName ? ` - ${voucher.sectionName}` : ""}
                  </p>
                  <p>
                    <span className="text-slate-500">Father / Family:</span>{" "}
                    {voucher.fatherName} ({voucher.familyCode})
                  </p>
                </div>

                <div className="space-y-0.5 sm:text-right">
                  <p>
                    <span className="text-slate-500">Billing Month:</span>{" "}
                    <strong>{monthLabel}</strong>
                  </p>
                  <p>
                    <span className="text-slate-500">Issue Date:</span>{" "}
                    {voucher.issue_date}
                  </p>
                  <p>
                    <span className="text-slate-500">Due Date:</span>{" "}
                    <strong className="text-rose-700">{voucher.due_date}</strong>
                  </p>
                  <p>
                    <span className="text-slate-500">Status:</span>{" "}
                    <strong>{VOUCHER_STATUS_LABELS[voucher.status]}</strong>
                  </p>
                </div>
              </div>

              <div className="mt-3 overflow-hidden rounded-lg border border-slate-200 text-xs">
                <div className="flex justify-between bg-slate-50 px-3 py-1.5 font-semibold text-slate-600">
                  <span>Fee Description</span>
                  <span>Amount</span>
                </div>
                <div className="divide-y divide-slate-100">
                  {voucher.items.map((item) => (
                    <div key={item.id} className="flex justify-between px-3 py-1">
                      <span>{item.description}</span>
                      <span className="font-mono">
                        {formatPKR(item.amount_pkr)}
                      </span>
                    </div>
                  ))}
                  {voucher.discount_pkr > 0 ? (
                    <div className="flex justify-between px-3 py-1 text-emerald-700">
                      <span>Kinship / Scholarship Concession</span>
                      <span className="font-mono">
                        - {formatPKR(voucher.discount_pkr)}
                      </span>
                    </div>
                  ) : null}
                  {voucher.arrears_pkr > 0 ? (
                    <div className="flex justify-between px-3 py-1 text-amber-700">
                      <span>Carried-Forward Arrears</span>
                      <span className="font-mono">
                        {formatPKR(voucher.arrears_pkr)}
                      </span>
                    </div>
                  ) : null}
                  {voucher.late_fee_pkr > 0 ? (
                    <div className="flex justify-between px-3 py-1 text-rose-700">
                      <span>Late Fee Surcharge</span>
                      <span className="font-mono">
                        {formatPKR(voucher.late_fee_pkr)}
                      </span>
                    </div>
                  ) : null}
                  {voucher.write_off_pkr > 0 ? (
                    <div className="flex justify-between px-3 py-1 text-emerald-700">
                      <span>Fee Write-off / Waiver</span>
                      <span className="font-mono">
                        - {formatPKR(voucher.write_off_pkr)}
                      </span>
                    </div>
                  ) : null}
                  {voucher.paid_amount_pkr > 0 ? (
                    <div className="flex justify-between px-3 py-1 text-slate-600">
                      <span>Paid So Far</span>
                      <span className="font-mono">
                        - {formatPKR(voucher.paid_amount_pkr)}
                      </span>
                    </div>
                  ) : null}
                  <div className="flex justify-between bg-slate-50 px-3 py-1.5 font-bold text-slate-900">
                    <span>Net Payable Due</span>
                    <span className="font-mono">
                      {formatPKR(voucher.remainingDuePkr)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
                <div>
                  <div
                    className="h-10 w-52 [&>svg]:h-full [&>svg]:w-full"
                    dangerouslySetInnerHTML={{ __html: svg }}
                  />
                  <p className="mt-0.5 font-mono text-[10px] text-slate-600">
                    {voucher.barcode_value}
                  </p>
                </div>
                <p className="text-[10px] text-slate-500">
                  Pay via School Cash Counter, JazzCash, EasyPaisa, or Bank IBFT.
                </p>
              </div>
            </div>
          ))}
        </div>

        <DialogFooter className="print:hidden">
          <Button asChild variant="outline" size="sm">
            <a
              href={`/api/challans/${voucher.id}/pdf?download=1`}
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
            Print Challan
          </Button>
          <Button type="button" size="sm" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function PaymentReceiptDialog({
  payment,
  tenant,
  open,
  onOpenChange,
}: {
  payment: FeePaymentJoinedRow | null;
  tenant: Pick<Tenant, "name" | "city" | "province" | "phone" | "primary_color">;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  if (!payment) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader className="print:hidden">
          <DialogTitle className="flex items-center gap-2 text-base">
            <Receipt className="h-4 w-4 text-primary" />
            Official Fee Receipt — {payment.receipt_no}
          </DialogTitle>
          <DialogDescription>
            Printable counter cash / online payment acknowledgment slip.
          </DialogDescription>
        </DialogHeader>

        <div
          className="rounded-xl border-2 bg-white p-5 text-xs text-slate-900"
          style={{ borderColor: tenant.primary_color || "#0f766e" }}
        >
          <div className="border-b border-slate-200 pb-3 text-center">
            <h3
              className="text-base font-bold uppercase"
              style={{ color: tenant.primary_color || "#0f766e" }}
            >
              {tenant.name}
            </h3>
            <p className="text-[11px] text-slate-500">
              {tenant.city}, {tenant.province}
              {tenant.phone ? ` • ${tenant.phone}` : ""}
            </p>
            <p className="mt-1 font-semibold uppercase tracking-wider text-slate-700">
              Fee Payment Receipt
            </p>
          </div>

          <div className="mt-3 space-y-2">
            <div className="flex justify-between">
              <span className="text-slate-500">Receipt No.</span>
              <span className="font-mono font-bold">{payment.receipt_no}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Challan No.</span>
              <span className="font-mono">{payment.challanNo}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Student</span>
              <span className="font-medium">
                {payment.studentName} ({payment.admissionNo})
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Father Name</span>
              <span>{payment.fatherName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Class</span>
              <span>{payment.className}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Method</span>
              <span>{PAYMENT_METHOD_LABELS[payment.payment_method]}</span>
            </div>
            {payment.gateway_txn_ref ? (
              <div className="flex justify-between">
                <span className="text-slate-500">Ref / TID</span>
                <span className="font-mono">{payment.gateway_txn_ref}</span>
              </div>
            ) : null}
            <div className="flex justify-between">
              <span className="text-slate-500">Status</span>
              <span className="font-semibold">
                {PAYMENT_STATUS_LABELS[payment.status]}
              </span>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-bold">
              <span>Amount Received</span>
              <span className="font-mono text-emerald-700">
                {formatPKR(payment.amount_pkr)}
              </span>
            </div>
            <p className="pt-2 text-center text-[10px] text-slate-500">
              Recorded at {payment.paid_at.slice(0, 16).replace("T", " ")} UTC
            </p>
          </div>
        </div>

        <DialogFooter className="print:hidden">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => window.print()}
          >
            <Printer className="h-4 w-4" />
            Print Receipt
          </Button>
          <Button type="button" size="sm" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

