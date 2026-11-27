import "server-only";
import crypto from "node:crypto";

const CIPHER_PREFIX = "v1";

function deriveAesKey(): Buffer {
  const configured = process.env.CREDENTIALS_ENCRYPTION_KEY?.trim();
  if (configured) {
    if (/^[0-9a-fA-F]{64}$/.test(configured)) {
      return Buffer.from(configured, "hex");
    }
    try {
      const b64 = Buffer.from(configured, "base64");
      if (b64.length === 32) {
        return b64;
      }
    } catch {
      // Fall through to deterministic SHA-256 key derivation
    }
    return crypto.createHash("sha256").update(configured, "utf8").digest();
  }

  const fallbackSeed =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    "amdvex-school-local-fallback";
  return crypto
    .createHash("sha256")
    .update(`${fallbackSeed}:amdvex-tenant-creds-v1`, "utf8")
    .digest();
}

export function encryptSecret(plaintext: string): string {
  const clean = plaintext.trim();
  const key = deriveAesKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(clean, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${CIPHER_PREFIX}:${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptSecret(
  ciphertext: string | null | undefined
): string | null {
  if (!ciphertext) return null;
  const parts = ciphertext.split(":");
  if (parts.length !== 4 || parts[0] !== CIPHER_PREFIX) {
    return null;
  }
  const [, ivHex, tagHex, dataHex] = parts;
  if (!ivHex || !tagHex || !dataHex) return null;

  try {
    const key = deriveAesKey();
    const iv = Buffer.from(ivHex, "hex");
    const tag = Buffer.from(tagHex, "hex");
    const data = Buffer.from(dataHex, "hex");
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([
      decipher.update(data),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    return null;
  }
}

export function maskSecretTail(secret: string | null | undefined): string | null {
  const trimmed = secret?.trim();
  if (!trimmed) return null;
  return trimmed.slice(-4);
}

