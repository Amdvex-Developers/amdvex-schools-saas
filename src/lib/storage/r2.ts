import "server-only";
import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { getR2Env } from "@/lib/env";

export type TenantAssetFolder =
  | "student-photos"
  | "fee-challans"
  | "certificates"
  | "result-cards"
  | "school-logos";

let cachedClient: S3Client | null = null;

export function getR2Client(): S3Client {
  if (cachedClient) return cachedClient;
  const { accountId, accessKeyId, secretAccessKey } = getR2Env();
  cachedClient = new S3Client({
    region: "auto",
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
  });
  return cachedClient;
}

export function buildTenantAssetKey(
  tenantId: string,
  folder: TenantAssetFolder,
  filename: string
): string {
  const sanitized = filename
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, "-")
    .replace(/-+/g, "-");
  return `tenants/${tenantId}/${folder}/${sanitized}`;
}

export async function createUploadPresignedUrl(params: {
  key: string;
  contentType: string;
  expiresInSeconds?: number;
}) {
  const { bucketName } = getR2Env();
  const command = new PutObjectCommand({
    Bucket: bucketName,
    Key: params.key,
    ContentType: params.contentType,
  });
  return getSignedUrl(getR2Client(), command, {
    expiresIn: params.expiresInSeconds ?? 300,
  });
}

export async function createDownloadPresignedUrl(params: {
  key: string;
  expiresInSeconds?: number;
}) {
  const { bucketName, publicBaseUrl } = getR2Env();
  if (publicBaseUrl) {
    return `${publicBaseUrl.replace(/\/$/, "")}/${params.key}`;
  }
  const command = new GetObjectCommand({
    Bucket: bucketName,
    Key: params.key,
  });
  return getSignedUrl(getR2Client(), command, {
    expiresIn: params.expiresInSeconds ?? 600,
  });
}

