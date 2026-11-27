/**
 * Pakistani school domain formatters & validators (PKR, CNIC, Phone, Shifts).
 */

export const PAKISTAN_PROVINCES = [
  "Punjab",
  "Sindh",
  "Khyber Pakhtunkhwa",
  "Balochistan",
  "Islamabad Capital Territory",
  "Gilgit-Baltistan",
  "Azad Jammu & Kashmir",
] as const;

export const SHIFT_LABELS = {
  morning: "Morning Shift",
  evening: "Evening Shift",
} as const;

export function formatPKR(
  amount: number | string,
  options: { decimals?: number; prefix?: string } = {}
): string {
  const numeric = typeof amount === "string" ? Number(amount) : amount;
  const safe = Number.isFinite(numeric) ? numeric : 0;
  const decimals = options.decimals ?? 0;
  const prefix = options.prefix ?? "PKR";
  const formatted = new Intl.NumberFormat("en-PK", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe);
  return `${prefix} ${formatted}`;
}

export function normalizeCnic(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 13);
  if (digits.length <= 5) return digits;
  if (digits.length <= 12) return `${digits.slice(0, 5)}-${digits.slice(5)}`;
  return `${digits.slice(0, 5)}-${digits.slice(5, 12)}-${digits.slice(12)}`;
}

export function isValidCnic(raw: string): boolean {
  return /^\d{5}-\d{7}-\d$/.test(raw.trim());
}

/**
 * Normalizes Pakistani mobile numbers (`03001234567`, `0300-1234567`, `+923001234567`)
 * into canonical E.164 `+923XXXXXXXXX` or returns null if invalid.
 */
export function normalizePkPhone(raw: string): string | null {
  const cleaned = raw.replace(/[\s\-()]/g, "");
  if (/^\+923\d{9}$/.test(cleaned)) {
    return cleaned;
  }
  if (/^923\d{9}$/.test(cleaned)) {
    return `+${cleaned}`;
  }
  if (/^03\d{9}$/.test(cleaned)) {
    return `+92${cleaned.slice(1)}`;
  }
  return null;
}

export function formatPkPhoneDisplay(raw: string): string {
  const e164 = normalizePkPhone(raw);
  if (!e164) return raw;
  const local = `0${e164.slice(3)}`;
  return `${local.slice(0, 4)}-${local.slice(4)}`;
}

export function isValidPkPhone(raw: string): boolean {
  return normalizePkPhone(raw) !== null;
}

