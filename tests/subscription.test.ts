import { describe, expect, it } from "vitest";
import {
  evaluateSubscriptionStatus,
  getRoleHomePath,
} from "@/lib/tenant/subscription";

describe("Subscription Enforcement & Role Routing", () => {
  const now = new Date("2026-11-25T12:00:00Z");

  it("allows active subscriptions with future end date", () => {
    const res = evaluateSubscriptionStatus(
      {
        status: "active",
        subscription_ends_at: "2026-12-15T12:00:00Z",
      },
      now
    );
    expect(res.isLocked).toBe(false);
    expect(res.reason).toBe("active");
    expect(res.daysRemaining).toBe(20);
    expect(res.isExpiringSoon).toBe(false);
  });

  it("flags active subscriptions expiring within 5 days", () => {
    const res = evaluateSubscriptionStatus(
      {
        status: "active",
        subscription_ends_at: "2026-11-28T12:00:00Z",
      },
      now
    );
    expect(res.isLocked).toBe(false);
    expect(res.isExpiringSoon).toBe(true);
    expect(res.daysRemaining).toBe(3);
  });

  it("locks expired active or trial subscriptions", () => {
    const expiredActive = evaluateSubscriptionStatus(
      {
        status: "active",
        subscription_ends_at: "2026-11-24T12:00:00Z",
      },
      now
    );
    expect(expiredActive.isLocked).toBe(true);
    expect(expiredActive.reason).toBe("expired");

    const expiredTrial = evaluateSubscriptionStatus(
      {
        status: "trial",
        subscription_ends_at: "2026-12-30T00:00:00Z",
        trial_ends_at: "2026-11-20T00:00:00Z",
      },
      now
    );
    expect(expiredTrial.isLocked).toBe(true);
    expect(expiredTrial.reason).toBe("expired");
  });

  it("locks suspended, past_due, and cancelled schools with notices", () => {
    const suspended = evaluateSubscriptionStatus(
      {
        status: "suspended",
        subscription_ends_at: "2026-12-25T00:00:00Z",
        suspension_reason: "Unpaid October invoice",
      },
      now
    );
    expect(suspended.isLocked).toBe(true);
    expect(suspended.reason).toBe("suspended");
    expect(suspended.noticeMessage).toContain("Unpaid October invoice");

    expect(
      evaluateSubscriptionStatus(
        { status: "past_due", subscription_ends_at: "2026-12-25T00:00:00Z" },
        now
      ).isLocked
    ).toBe(true);
  });

  it("maps every role to its dedicated portal path", () => {
    expect(getRoleHomePath("super_admin")).toBe("/super-admin");
    expect(getRoleHomePath("school_admin")).toBe("/admin");
    expect(getRoleHomePath("accountant")).toBe("/accountant");
    expect(getRoleHomePath("teacher")).toBe("/teacher");
    expect(getRoleHomePath("parent")).toBe("/parent");
  });
});

