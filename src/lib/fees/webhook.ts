import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

export function computeWebhookSignatureHex(
  payloadRaw: string,
  secret: string
): string {
  return createHmac("sha256", secret).update(payloadRaw, "utf8").digest("hex");
}

export function verifyWebhookSignatureHex(
  payloadRaw: string,
  secret: string,
  providedSignature: string | null | undefined
): boolean {
  if (!secret || !providedSignature) return false;
  const normalized = providedSignature.trim().toLowerCase().replace(/^sha256=/, "");
  if (!/^[0-9a-f]{64}$/.test(normalized)) return false;

  const expected = computeWebhookSignatureHex(payloadRaw, secret);
  return timingSafeEqual(
    Buffer.from(expected, "hex"),
    Buffer.from(normalized, "hex")
  );
}

