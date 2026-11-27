import { NextResponse, type NextRequest } from "next/server";
import * as z from "zod";
import { hasServiceRoleEnv } from "@/lib/env";
import { resolveVoucherStatus } from "@/lib/fees/schemas";
import { verifyWebhookSignatureHex } from "@/lib/fees/webhook";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import type {
  FeePayment,
  FeeVoucher,
  PaymentGatewayConfig,
  PaymentGatewayProvider,
} from "@/types/database";

const WebhookPayloadSchema = z.object({
  tenantId: z.uuid().optional(),
  challanNo: z.string().trim().optional(),
  barcodeValue: z.string().trim().optional(),
  gatewayTxnRef: z.string().trim().min(3),
  amountPkr: z.coerce.number().positive(),
  status: z.enum(["verified", "paid", "failed"]).default("verified"),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ provider: string }> }
) {
  const { provider } = await context.params;
  if (provider !== "jazzcash" && provider !== "easypaisa") {
    return NextResponse.json(
      { error: "Unsupported payment gateway provider." },
      { status: 400 }
    );
  }

  if (!hasServiceRoleEnv()) {
    return NextResponse.json(
      { error: "Service role credentials required for webhook settlement." },
      { status: 503 }
    );
  }

  const rawBody = await request.text();
  let jsonBody: unknown;
  try {
    jsonBody = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = WebhookPayloadSchema.safeParse(jsonBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Malformed webhook payload.", issues: z.flattenError(parsed.error) },
      { status: 400 }
    );
  }

  const admin = createSupabaseAdminClient();
  const data = parsed.data;

  // Locate target fee voucher by barcodeValue or (tenantId + challanNo)
  let voucherQuery = admin.from("fee_vouchers").select("*");
  if (data.barcodeValue) {
    voucherQuery = voucherQuery.eq("barcode_value", data.barcodeValue);
  } else if (data.tenantId && data.challanNo) {
    voucherQuery = voucherQuery
      .eq("tenant_id", data.tenantId)
      .eq("challan_no", data.challanNo);
  } else {
    return NextResponse.json(
      { error: "Provide barcodeValue or tenantId + challanNo." },
      { status: 400 }
    );
  }

  const { data: voucherRow } = await voucherQuery.maybeSingle();
  const voucher = voucherRow as FeeVoucher | null;

  if (!voucher) {
    return NextResponse.json(
      { error: "Target fee challan not found." },
      { status: 404 }
    );
  }

  const { data: gwRow } = await admin
    .from("payment_gateway_configs")
    .select("*")
    .eq("tenant_id", voucher.tenant_id)
    .eq("provider", provider as PaymentGatewayProvider)
    .maybeSingle();

  const gatewayConfig = gwRow as PaymentGatewayConfig | null;
  if (!gatewayConfig?.is_enabled || !gatewayConfig.webhook_secret) {
    await admin.from("payment_webhook_logs").insert({
      tenant_id: voucher.tenant_id,
      provider,
      gateway_txn_ref: data.gatewayTxnRef,
      signature_valid: false,
      payload: jsonBody as Record<string, unknown>,
      processing_status: "rejected",
      error_message: "Gateway disabled or webhook secret not configured.",
    });
    return NextResponse.json(
      { error: "Gateway not active or missing webhook secret." },
      { status: 403 }
    );
  }

  const providedSig =
    request.headers.get("x-webhook-signature") ??
    request.headers.get("x-hub-signature-256");
  const sigValid = verifyWebhookSignatureHex(
    rawBody,
    gatewayConfig.webhook_secret,
    providedSig
  );

  if (!sigValid) {
    await admin.from("payment_webhook_logs").insert({
      tenant_id: voucher.tenant_id,
      provider,
      gateway_txn_ref: data.gatewayTxnRef,
      signature_valid: false,
      payload: jsonBody as Record<string, unknown>,
      processing_status: "invalid_signature",
      error_message: "HMAC-SHA256 webhook signature mismatch.",
    });
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  }

  // Idempotency: check if this gateway_txn_ref already settled cleanly
  const { data: existingPayRow } = await admin
    .from("fee_payments")
    .select("*")
    .eq("tenant_id", voucher.tenant_id)
    .eq("gateway_txn_ref", data.gatewayTxnRef)
    .maybeSingle();

  const existingPay = existingPayRow as FeePayment | null;
  if (existingPay?.status === "verified") {
    await admin.from("payment_webhook_logs").insert({
      tenant_id: voucher.tenant_id,
      provider,
      gateway_txn_ref: data.gatewayTxnRef,
      signature_valid: true,
      payload: jsonBody as Record<string, unknown>,
      processing_status: "duplicate_ignored",
    });
    return NextResponse.json({ ok: true, duplicate: true, receiptNo: existingPay.receipt_no });
  }

  if (data.status === "failed") {
    if (existingPay && existingPay.status === "pending") {
      await admin
        .from("fee_payments")
        .update({ status: "failed", gateway_raw_payload: jsonBody as Record<string, unknown> })
        .eq("id", existingPay.id);
    }
    await admin.from("payment_webhook_logs").insert({
      tenant_id: voucher.tenant_id,
      provider,
      gateway_txn_ref: data.gatewayTxnRef,
      signature_valid: true,
      payload: jsonBody as Record<string, unknown>,
      processing_status: "recorded_failure",
    });
    return NextResponse.json({ ok: true, status: "failed" });
  }

  if (existingPay && existingPay.status === "pending") {
    await admin
      .from("fee_payments")
      .update({
        status: "verified",
        gateway_raw_payload: jsonBody as Record<string, unknown>,
        paid_at: new Date().toISOString(),
      })
      .eq("id", existingPay.id);
  } else {
    const year = new Date().getFullYear();
    const receiptNo = `WEB-${year}-${data.gatewayTxnRef.slice(-6).toUpperCase()}`;
    await admin.from("fee_payments").insert({
      tenant_id: voucher.tenant_id,
      voucher_id: voucher.id,
      student_id: voucher.student_id,
      receipt_no: receiptNo,
      amount_pkr: data.amountPkr,
      payment_method: provider,
      status: "verified",
      gateway_txn_ref: data.gatewayTxnRef,
      gateway_raw_payload: jsonBody as Record<string, unknown>,
    });
  }

  const nextPaid =
    Math.round((Number(voucher.paid_amount_pkr) + data.amountPkr) * 100) / 100;
  const nextStatus = resolveVoucherStatus({
    totalPayablePkr: Number(voucher.total_payable_pkr),
    paidAmountPkr: nextPaid,
    dueDate: voucher.due_date,
    todayIso: new Date().toISOString().slice(0, 10),
  });

  await admin
    .from("fee_vouchers")
    .update({ paid_amount_pkr: nextPaid, status: nextStatus })
    .eq("id", voucher.id)
    .eq("tenant_id", voucher.tenant_id);

  await admin.from("payment_webhook_logs").insert({
    tenant_id: voucher.tenant_id,
    provider,
    gateway_txn_ref: data.gatewayTxnRef,
    signature_valid: true,
    payload: jsonBody as Record<string, unknown>,
    processing_status: "settled",
  });

  return NextResponse.json({
    ok: true,
    challanNo: voucher.challan_no,
    voucherStatus: nextStatus,
  });
}

