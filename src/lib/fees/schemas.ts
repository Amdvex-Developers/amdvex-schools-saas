import * as z from "zod";
import type {
  FeeFrequency,
  PaymentMethod,
  PaymentStatus,
  StudentScholarship,
  VoucherStatus,
} from "@/types/database";

export const DEFAULT_PAKISTANI_FEE_HEADS: Array<{
  name: string;
  frequency: FeeFrequency;
  isRefundable: boolean;
}> = [
  { name: "Monthly Tuition Fee", frequency: "monthly", isRefundable: false },
  { name: "Computer / Science Lab Fee", frequency: "monthly", isRefundable: false },
  { name: "Annual Development & Stationery Fund", frequency: "annual", isRefundable: false },
  { name: "Examination Fee", frequency: "exam", isRefundable: false },
  { name: "Admission Fee", frequency: "one_time", isRefundable: false },
  { name: "Security Deposit (Refundable)", frequency: "one_time", isRefundable: true },
];

export const FEE_FREQUENCY_LABELS: Record<FeeFrequency, string> = {
  monthly: "Monthly",
  annual: "Annual",
  one_time: "One-Time",
  exam: "Examination",
};

export const VOUCHER_STATUS_LABELS: Record<VoucherStatus, string> = {
  unpaid: "Unpaid",
  partial: "Partially Paid",
  paid: "Paid",
  overdue: "Overdue",
  cancelled: "Cancelled",
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: "Counter Cash",
  jazzcash: "JazzCash",
  easypaisa: "EasyPaisa",
  bank_transfer: "Bank Transfer / IBFT",
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  pending: "Pending Approval",
  verified: "Verified",
  failed: "Rejected / Failed",
  reversed: "Reversed",
};

export const FeeHeadSchema = z.object({
  headId: z
    .string()
    .trim()
    .optional()
    .refine((v) => !v || z.uuid().safeParse(v).success, {
      error: "Invalid fee head ID.",
    }),
  name: z
    .string()
    .trim()
    .min(2, { error: "Fee head name must be at least 2 characters." })
    .max(80),
  frequency: z.enum(["monthly", "annual", "one_time", "exam"]),
  isRefundable: z.boolean().default(false),
  isActive: z.boolean().default(true),
});

export const FeeStructureSchema = z.object({
  academicYearId: z.uuid({ error: "Select an academic year." }),
  classId: z.uuid({ error: "Select a class." }),
  feeHeadId: z.uuid({ error: "Select a fee head." }),
  amountPkr: z.coerce
    .number()
    .min(0, { error: "Fee amount cannot be negative." })
    .max(500000, { error: "Amount exceeds max limit." }),
  dueDayOfMonth: z.coerce
    .number()
    .int()
    .min(1, { error: "Due day must be between 1 and 28." })
    .max(28, { error: "Due day must be between 1 and 28." })
    .default(10),
  lateFeePkr: z.coerce
    .number()
    .min(0, { error: "Late fee cannot be negative." })
    .max(50000)
    .default(0),
});

export const StudentScholarshipSchema = z
  .object({
    studentId: z.uuid({ error: "Select a student." }),
    title: z
      .string()
      .trim()
      .min(2, { error: "Enter scholarship or concession title." })
      .max(80),
    discountMode: z.enum(["percent", "fixed_pkr"]),
    discountValue: z.coerce
      .number()
      .positive({ error: "Discount value must be greater than zero." })
      .max(500000),
    appliesToFeeHeadId: z
      .string()
      .trim()
      .optional()
      .refine((v) => !v || z.uuid().safeParse(v).success, {
        error: "Invalid fee head filter.",
      }),
  })
  .refine(
    (d) => (d.discountMode === "percent" ? d.discountValue <= 100 : true),
    {
      path: ["discountValue"],
      error: "Percentage concession cannot exceed 100%.",
    }
  );

export const GenerateMonthlyChallansSchema = z
  .object({
    academicYearId: z.uuid({ error: "Select an academic year." }),
    billingMonth: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}$/, { error: "Select billing month (YYYY-MM)." }),
    scope: z.enum(["all", "class", "student"]).default("all"),
    classId: z
      .string()
      .trim()
      .optional()
      .refine((v) => !v || z.uuid().safeParse(v).success, {
        error: "Invalid class ID.",
      }),
    studentId: z
      .string()
      .trim()
      .optional()
      .refine((v) => !v || z.uuid().safeParse(v).success, {
        error: "Invalid student ID.",
      }),
    includeFrequencies: z
      .array(z.enum(["monthly", "annual", "one_time", "exam"]))
      .min(1, { error: "Select at least one fee frequency to bill." }),
    dueDateOverride: z
      .string()
      .trim()
      .optional()
      .refine((v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), {
        error: "Enter valid due date (YYYY-MM-DD).",
      }),
    carryForwardArrears: z.boolean().default(true),
    notes: z.string().trim().max(250).optional(),
    notifyChannel: z.enum(["auto", "none", "sms", "whatsapp"]).default("auto"),
  })
  .refine((d) => d.scope !== "class" || Boolean(d.classId), {
    path: ["classId"],
    error: "Select a class when scope is Single Class.",
  })
  .refine((d) => d.scope !== "student" || Boolean(d.studentId), {
    path: ["studentId"],
    error: "Select a student when scope is Single Student.",
  });

export const CollectCashPaymentSchema = z.object({
  voucherId: z.uuid({ error: "Invalid voucher identifier." }),
  amountPkr: z.coerce
    .number()
    .positive({ error: "Payment amount must be greater than zero." })
    .max(5000000),
  paymentMethod: z.enum(["cash", "bank_transfer", "jazzcash", "easypaisa"]),
  referenceNote: z.string().trim().max(120).optional(),
});

export const VoucherAdjustmentSchema = z.object({
  voucherId: z.uuid({ error: "Invalid voucher identifier." }),
  lateFeePkr: z.coerce.number().min(0).max(100000).default(0),
  writeOffPkr: z.coerce.number().min(0).max(500000).default(0),
  dueDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, {
    error: "Enter a valid due date.",
  }),
  notes: z.string().trim().max(250).optional(),
});

export const SubmitParentPaymentProofSchema = z.object({
  voucherId: z.uuid({ error: "Invalid fee challan." }),
  amountPkr: z.coerce
    .number()
    .positive({ error: "Amount must be greater than zero." })
    .max(5000000),
  paymentMethod: z.enum(["jazzcash", "easypaisa", "bank_transfer"]),
  gatewayTxnRef: z
    .string()
    .trim()
    .min(4, { error: "Enter valid TID / Transaction Reference (min 4 chars)." })
    .max(64),
  senderNote: z.string().trim().max(160).optional(),
});

export const ReviewPendingPaymentSchema = z.object({
  paymentId: z.uuid({ error: "Invalid payment ID." }),
  decision: z.enum(["approve", "reject"]),
});

export const SaveGatewayConfigSchema = z.object({
  provider: z.enum(["jazzcash", "easypaisa"]),
  isEnabled: z.boolean().default(false),
  isSandbox: z.boolean().default(true),
  merchantId: z.string().trim().max(80).optional(),
  storeId: z.string().trim().max(80).optional(),
  accountTitle: z.string().trim().max(120).optional(),
  webhookSecret: z.string().trim().max(120).optional(),
});

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface VoucherItemDraft {
  feeHeadId: string | null;
  description: string;
  amountPkr: number;
}

export function computeVoucherAmounts(input: {
  items: VoucherItemDraft[];
  siblingDiscountPercent: number;
  scholarships: Array<
    Pick<
      StudentScholarship,
      "discount_mode" | "discount_value" | "applies_to_fee_head_id" | "is_active"
    >
  >;
  arrearsPkr?: number;
  lateFeePkr?: number;
  writeOffPkr?: number;
  paidAmountPkr?: number;
}): {
  subtotalPkr: number;
  scholarshipDiscountPkr: number;
  siblingDiscountPkr: number;
  discountPkr: number;
  totalPayablePkr: number;
  remainingDuePkr: number;
} {
  const subtotalPkr = round2(
    input.items.reduce((acc, item) => acc + Math.max(0, Number(item.amountPkr)), 0)
  );

  let rawScholarshipDiscount = 0;
  for (const sch of input.scholarships) {
    if (!sch.is_active) continue;
    const baseAmount = sch.applies_to_fee_head_id
      ? input.items
          .filter((item) => item.feeHeadId === sch.applies_to_fee_head_id)
          .reduce((acc, item) => acc + Math.max(0, Number(item.amountPkr)), 0)
      : subtotalPkr;

    if (baseAmount <= 0) continue;

    if (sch.discount_mode === "percent") {
      const pct = Math.min(100, Math.max(0, Number(sch.discount_value)));
      rawScholarshipDiscount += (baseAmount * pct) / 100;
    } else {
      rawScholarshipDiscount += Math.min(baseAmount, Math.max(0, Number(sch.discount_value)));
    }
  }

  const scholarshipDiscountPkr = Math.min(
    subtotalPkr,
    round2(rawScholarshipDiscount)
  );
  const afterScholarship = Math.max(0, round2(subtotalPkr - scholarshipDiscountPkr));
  const clampedSiblingPct = Math.min(
    100,
    Math.max(0, Number(input.siblingDiscountPercent) || 0)
  );
  const siblingDiscountPkr = round2(
    (afterScholarship * clampedSiblingPct) / 100
  );
  const discountPkr = Math.min(
    subtotalPkr,
    round2(scholarshipDiscountPkr + siblingDiscountPkr)
  );

  const arrears = Math.max(0, Number(input.arrearsPkr ?? 0));
  const lateFee = Math.max(0, Number(input.lateFeePkr ?? 0));
  const writeOff = Math.max(0, Number(input.writeOffPkr ?? 0));
  const paid = Math.max(0, Number(input.paidAmountPkr ?? 0));

  const totalPayablePkr = Math.max(
    0,
    round2(subtotalPkr - discountPkr + arrears + lateFee - writeOff)
  );
  const remainingDuePkr = Math.max(0, round2(totalPayablePkr - paid));

  return {
    subtotalPkr,
    scholarshipDiscountPkr,
    siblingDiscountPkr,
    discountPkr,
    totalPayablePkr,
    remainingDuePkr,
  };
}

export function resolveVoucherStatus(input: {
  totalPayablePkr: number;
  paidAmountPkr: number;
  dueDate: string;
  todayIso: string;
  currentStatus?: VoucherStatus;
}): VoucherStatus {
  if (input.currentStatus === "cancelled") {
    return "cancelled";
  }
  const payable = round2(Math.max(0, input.totalPayablePkr));
  const paid = round2(Math.max(0, input.paidAmountPkr));

  if (payable === 0 || paid >= payable) {
    return "paid";
  }
  if (paid > 0) {
    return "partial";
  }
  if (input.dueDate < input.todayIso) {
    return "overdue";
  }
  return "unpaid";
}

export function computeChallanDueDate(
  billingMonthIso: string,
  dueDayOfMonth: number
): string {
  const [yStr, mStr] = billingMonthIso.split("-");
  const day = Math.min(28, Math.max(1, Math.trunc(dueDayOfMonth)));
  return `${yStr}-${mStr}-${String(day).padStart(2, "0")}`;
}

export function buildChallanBarcodeValue(
  tenantId: string,
  billingMonthCompact: string,
  sequence: number
): string {
  const tag = tenantId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 6).toUpperCase();
  return `AMD-${tag}-${billingMonthCompact}-${String(sequence).padStart(4, "0")}`;
}

export function formatBillingMonthLabel(billingMonthDate: string): string {
  const match = /^(\d{4})-(\d{2})/.exec(billingMonthDate.trim());
  if (!match) return billingMonthDate;
  const year = Number.parseInt(match[1] ?? "2026", 10);
  const monthIdx = Number.parseInt(match[2] ?? "1", 10) - 1;
  const months = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];
  return `${months[monthIdx] ?? match[2]} ${year}`;
}

