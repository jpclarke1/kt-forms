// S3-compatible storage for document uploads
// Uses AWS SDK v3 for direct S3 access

import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, ListObjectsV2Command, HeadObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

type StorageConfig = {
  client: S3Client;
  bucket: string;
};

let cachedConfig: StorageConfig | null = null;

function getStorageConfig(): StorageConfig {
  if (cachedConfig) return cachedConfig;

  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
  const region = process.env.AWS_REGION || "us-east-1";
  const bucket = process.env.AWS_S3_BUCKET;

  if (!accessKeyId || !secretAccessKey) {
    throw new Error(
      "S3 credentials missing: set AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY"
    );
  }

  if (!bucket) {
    throw new Error("S3 bucket missing: set AWS_S3_BUCKET");
  }

  const client = new S3Client({
    region,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
  });

  cachedConfig = { client, bucket };
  return cachedConfig;
}

function normalizeKey(relKey: string): string {
  return relKey.replace(/^\/+/, "");
}

function getContentType(key: string): string {
  const ext = key.split(".").pop()?.toLowerCase();
  const mimeTypes: Record<string, string> = {
    pdf: "application/pdf",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    svg: "image/svg+xml",
    json: "application/json",
    txt: "text/plain",
    html: "text/html",
    css: "text/css",
    js: "application/javascript",
  };
  return mimeTypes[ext || ""] || "application/octet-stream";
}

export async function storagePut(
  relKey: string,
  data: Buffer | Uint8Array | string,
  contentType?: string
): Promise<{ key: string; url: string }> {
  const { client, bucket } = getStorageConfig();
  const key = normalizeKey(relKey);

  const body = typeof data === "string" ? Buffer.from(data) : data;
  const resolvedContentType = contentType || getContentType(key);

  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    Body: body,
    ContentType: resolvedContentType,
  });

  await client.send(command);

  // Generate a presigned URL for immediate access
  const url = await getPresignedUrl(client, bucket, key);

  return { key, url };
}

export async function storageGet(
  relKey: string
): Promise<{ key: string; url: string }> {
  const { client, bucket } = getStorageConfig();
  const key = normalizeKey(relKey);

  const url = await getPresignedUrl(client, bucket, key);

  return { key, url };
}

export async function storageDelete(relKey: string): Promise<{ success: boolean }> {
  const { client, bucket } = getStorageConfig();
  const key = normalizeKey(relKey);

  const command = new DeleteObjectCommand({
    Bucket: bucket,
    Key: key,
  });

  await client.send(command);
  return { success: true };
}

async function getPresignedUrl(
  client: S3Client,
  bucket: string,
  key: string
): Promise<string> {
  const command = new GetObjectCommand({
    Bucket: bucket,
    Key: key,
  });

  // URL valid for 1 hour
  return getSignedUrl(client, command, { expiresIn: 3600 });
}

// List all objects in S3 bucket (useful for recovery/diagnostics)
export async function storageList(prefix?: string): Promise<Array<{ key: string; size: number; lastModified: Date | undefined }>> {
  const { client, bucket } = getStorageConfig();

  const command = new ListObjectsV2Command({
    Bucket: bucket,
    Prefix: prefix ? normalizeKey(prefix) : undefined,
  });

  const response = await client.send(command);

  return (response.Contents || []).map(obj => ({
    key: obj.Key || '',
    size: obj.Size || 0,
    lastModified: obj.LastModified,
  }));
}

// Check if an object exists in S3
export async function storageExists(relKey: string): Promise<boolean> {
  const { client, bucket } = getStorageConfig();
  const key = normalizeKey(relKey);

  try {
    const command = new HeadObjectCommand({
      Bucket: bucket,
      Key: key,
    });
    await client.send(command);
    return true;
  } catch (error: any) {
    if (error.name === 'NotFound' || error.$metadata?.httpStatusCode === 404) {
      return false;
    }
    // Re-throw other errors
    throw error;
  }
}
