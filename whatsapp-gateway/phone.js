/**
 * Normalizes Pakistani & international phone numbers to WhatsApp JID format (`923xxxxxxxxx@s.whatsapp.net`).
 */
export function normalizePakistanDigits(rawPhone) {
  if (typeof rawPhone !== "string" && typeof rawPhone !== "number") {
    return null;
  }
  let digits = String(rawPhone).trim().replace(/[\s\-().+]/g, "");
  if (!digits) return null;

  if (digits.startsWith("00")) {
    digits = digits.slice(2);
  }
  if (digits.startsWith("0") && digits.length === 11) {
    digits = `92${digits.slice(1)}`;
  } else if (digits.startsWith("3") && digits.length === 10) {
    digits = `92${digits}`;
  }

  if (!/^\d{10,15}$/.test(digits)) {
    return null;
  }
  return digits;
}

export function formatPakistanJid(rawPhone) {
  const digits = normalizePakistanDigits(rawPhone);
  return digits ? `${digits}@s.whatsapp.net` : null;
}

export function extractPhoneFromBaileysUser(userId) {
  if (typeof userId !== "string" || !userId.trim()) return null;
  const rawDigits = userId.split(":")[0]?.split("@")[0]?.replace(/\D/g, "") ?? "";
  return rawDigits ? `+${rawDigits}` : null;
}
