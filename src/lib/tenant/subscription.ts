import type { AppRole, TenantStatus } from "@/types/database";

export interface SubscriptionCheckInput {
  status: TenantStatus;
  subscription_ends_at: string | Date;
  trial_ends_at?: string | Date | null;
  suspension_reason?: string | null;
}

export interface SubscriptionEvaluation {
  isLocked: boolean;
  reason: "active" | "trial" | "expired" | "past_due" | "suspended" | "cancelled";
  daysRemaining: number;
  isExpiringSoon: boolean;
  noticeTitle: string;
  noticeMessage: string;
}

export function evaluateSubscriptionStatus(
  tenant: SubscriptionCheckInput,
  now: Date = new Date()
): SubscriptionEvaluation {
  if (tenant.status === "suspended") {
    return {
      isLocked: true,
      reason: "suspended",
      daysRemaining: 0,
      isExpiringSoon: false,
      noticeTitle: "School Workspace Suspended",
      noticeMessage:
        tenant.suspension_reason?.trim() ||
        "This school portal has been suspended by the platform administrator. Please contact Amdvex Billing Support to restore access.",
    };
  }

  if (tenant.status === "cancelled") {
    return {
      isLocked: true,
      reason: "cancelled",
      daysRemaining: 0,
      isExpiringSoon: false,
      noticeTitle: "Subscription Cancelled",
      noticeMessage:
        "This school's SaaS subscription has been cancelled. Contact your platform administrator to reactivate your campus.",
    };
  }

  if (tenant.status === "past_due") {
    return {
      isLocked: true,
      reason: "past_due",
      daysRemaining: 0,
      isExpiringSoon: false,
      noticeTitle: "Subscription Payment Overdue",
      noticeMessage:
        "Your monthly subscription invoice is overdue. Operations are temporarily locked until the renewal invoice is settled.",
    };
  }

  const endTimestamp =
    tenant.status === "trial" && tenant.trial_ends_at
      ? new Date(tenant.trial_ends_at)
      : new Date(tenant.subscription_ends_at);

  const msRemaining = endTimestamp.getTime() - now.getTime();
  const daysRemaining = Math.max(0, Math.ceil(msRemaining / (1000 * 60 * 60 * 24)));

  if (Number.isNaN(endTimestamp.getTime()) || msRemaining <= 0) {
    return {
      isLocked: true,
      reason: "expired",
      daysRemaining: 0,
      isExpiringSoon: false,
      noticeTitle: "Monthly Subscription Expired",
      noticeMessage:
        "Your school's active billing period has ended. Renew your monthly plan to unlock admissions, fee collection, attendance, and parent access.",
    };
  }

  return {
    isLocked: false,
    reason: tenant.status === "trial" ? "trial" : "active",
    daysRemaining,
    isExpiringSoon: daysRemaining <= 5,
    noticeTitle: tenant.status === "trial" ? "Free Trial Active" : "Subscription Active",
    noticeMessage:
      daysRemaining <= 5
        ? `Subscription renews in ${daysRemaining} day${daysRemaining === 1 ? "" : "s"}.`
        : "Workspace operational.",
  };
}

export function getRoleHomePath(role: AppRole): string {
  switch (role) {
    case "super_admin":
      return "/super-admin";
    case "broker":
      return "/broker";
    case "school_admin":
      return "/admin";
    case "accountant":
      return "/accountant";
    case "teacher":
      return "/teacher";
    case "parent":
      return "/parent";
  }
}

export const ROLE_DISPLAY_NAMES: Record<AppRole, string> = {
  super_admin: "Platform Super Admin",
  broker: "Partner Broker",
  school_admin: "Principal / School Admin",
  accountant: "Fee Accountant",
  teacher: "Faculty / Teacher",
  parent: "Parent / Guardian",
};

