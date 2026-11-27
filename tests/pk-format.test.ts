import { describe, expect, it } from "vitest";
import {
  formatPKR,
  formatPkPhoneDisplay,
  isValidCnic,
  isValidPkPhone,
  normalizeCnic,
  normalizePkPhone,
} from "@/lib/pk-format";

describe("Pakistani School Formatting Utilities", () => {
  it("formats PKR currency values", () => {
    expect(formatPKR(9500)).toBe("PKR 9,500");
    expect(formatPKR(18000.5, { decimals: 2 })).toBe("PKR 18,000.50");
  });

  it("normalizes and validates NADRA CNIC numbers", () => {
    expect(normalizeCnic("3520212345671")).toBe("35202-1234567-1");
    expect(isValidCnic("35202-1234567-1")).toBe(true);
    expect(isValidCnic("35202-123456-1")).toBe(false);
  });

  it("normalizes and validates Pakistani mobile numbers", () => {
    expect(normalizePkPhone("0300-1234567")).toBe("+923001234567");
    expect(normalizePkPhone("923211234567")).toBe("+923211234567");
    expect(formatPkPhoneDisplay("+923001234567")).toBe("0300-1234567");
    expect(isValidPkPhone("03331234567")).toBe(true);
    expect(isValidPkPhone("042-111-222")).toBe(false);
  });
});

