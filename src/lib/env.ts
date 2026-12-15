export function getAppDomainConfig() {
  const rootDomain = (process.env.NEXT_PUBLIC_ROOT_DOMAIN || "localhost:3000")
    .trim()
    .toLowerCase();
  const protocol =
    (process.env.NEXT_PUBLIC_APP_PROTOCOL ||
      (rootDomain.startsWith("localhost") || rootDomain.startsWith("127.0.0.1")
        ? "http"
        : "https")) as "http" | "https";

  return {
    appName: process.env.NEXT_PUBLIC_APP_NAME || "Amdvex School SaaS",
    rootDomain,
    protocol,
  };
}

export function hasSupabaseEnv(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()
  );
}

export function hasServiceRoleEnv(): boolean {
  return Boolean(
    hasSupabaseEnv() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
}

export function getSupabasePublicEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!url || !anonKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY environment variables."
    );
  }

  return { url, anonKey };
}

export function getSupabaseServiceRoleEnv() {
  const { url } = getSupabasePublicEnv();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!serviceRoleKey) {
    throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY environment variable.");
  }

  return { url, serviceRoleKey };
}

export function hasR2Env(): boolean {
  return Boolean(
    process.env.R2_ACCOUNT_ID?.trim() &&
      process.env.R2_ACCESS_KEY_ID?.trim() &&
      process.env.R2_SECRET_ACCESS_KEY?.trim() &&
      process.env.R2_BUCKET_NAME?.trim()
  );
}

export function getR2Env() {
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const bucketName = process.env.R2_BUCKET_NAME?.trim();
  const publicBaseUrl = process.env.R2_PUBLIC_BASE_URL?.trim() || null;

  if (!accountId || !accessKeyId || !secretAccessKey || !bucketName) {
    throw new Error(
      "Missing Cloudflare R2 environment variables (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME)."
    );
  }

  return {
    accountId,
    accessKeyId,
    secretAccessKey,
    bucketName,
    publicBaseUrl,
  };
}

export function getCommsProviderEnv() {
  const smsApiUrl = process.env.SMS_PROVIDER_API_URL?.trim() || null;
  const smsApiKey = process.env.SMS_PROVIDER_API_KEY?.trim() || null;
  const smsSenderMask = process.env.SMS_DEFAULT_MASK?.trim() || "AMDVEX";
  const whatsappApiUrl = process.env.WHATSAPP_API_URL?.trim() || null;
  const whatsappAccessToken =
    process.env.WHATSAPP_ACCESS_TOKEN?.trim() || null;

  return {
    smsConfigured: Boolean(smsApiUrl && smsApiKey),
    whatsappConfigured: Boolean(whatsappApiUrl && whatsappAccessToken),
    smsApiUrl,
    smsApiKey,
    smsSenderMask,
    whatsappApiUrl,
    whatsappAccessToken,
  };
}

export function getWhatsAppGatewayEnv() {
  const url = process.env.WHATSAPP_GATEWAY_URL?.trim().replace(/\/+$/, "") || null;
  const secret = process.env.WHATSAPP_GATEWAY_SECRET?.trim() || null;

  return {
    configured: Boolean(url && secret),
    url,
    secret,
  };
}

