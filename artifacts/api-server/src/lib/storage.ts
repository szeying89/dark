import { createWriteStream, mkdirSync } from "fs";
import { join } from "path";
import { randomUUID } from "crypto";

/**
 * Storage backend: S3 when AWS_S3_BUCKET is set, local disk otherwise.
 * This lets the app run on EC2 with S3, or locally without any AWS creds.
 */

const S3_BUCKET = process.env.AWS_S3_BUCKET;
const UPLOAD_DIR = process.env.UPLOAD_DIR ?? "/tmp/threat-modelling-uploads";

// Lazy-loaded S3 client — only imported when AWS_S3_BUCKET is set
let _s3: any = null;
async function getS3() {
  if (_s3) return _s3;
  const { S3Client } = await import("@aws-sdk/client-s3");
  _s3 = new S3Client({
    region: process.env.AWS_REGION ?? "us-east-1",
  });
  return _s3;
}

export interface StoredFile {
  path: string;   // S3 key or local absolute path
  url: string;    // public URL or file:// URI
  backend: "s3" | "local";
}

/**
 * Stores a file buffer. Returns a path string suitable for saving to DB.
 */
export async function storeFile(
  buffer: Buffer,
  originalName: string,
  folder: string = "uploads"
): Promise<StoredFile> {
  const ext = originalName.split(".").pop() ?? "bin";
  const key = `${folder}/${randomUUID()}.${ext}`;

  if (S3_BUCKET) {
    const { PutObjectCommand } = await import("@aws-sdk/client-s3");
    const s3 = await getS3();
    await s3.send(new PutObjectCommand({
      Bucket: S3_BUCKET,
      Key: key,
      Body: buffer,
      ContentDisposition: `attachment; filename="${originalName}"`,
    }));
    const url = `https://${S3_BUCKET}.s3.${process.env.AWS_REGION ?? "us-east-1"}.amazonaws.com/${key}`;
    return { path: key, url, backend: "s3" };
  }

  // Local disk fallback
  const dir = join(UPLOAD_DIR, folder);
  mkdirSync(dir, { recursive: true });
  const localPath = join(dir, `${randomUUID()}.${ext}`);
  await writeFile(localPath, buffer);
  return { path: localPath, url: `file://${localPath}`, backend: "local" };
}

/**
 * Retrieves a file buffer by its stored path.
 */
export async function retrieveFile(storedPath: string, backend: "s3" | "local" = "local"): Promise<Buffer> {
  if (backend === "s3" && S3_BUCKET) {
    const { GetObjectCommand } = await import("@aws-sdk/client-s3");
    const s3 = await getS3();
    const result = await s3.send(new GetObjectCommand({ Bucket: S3_BUCKET, Key: storedPath }));
    const chunks: Buffer[] = [];
    for await (const chunk of result.Body as AsyncIterable<Uint8Array>) {
      chunks.push(Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
  }
  const { readFile } = await import("fs/promises");
  return readFile(storedPath);
}

/**
 * Generates a pre-signed download URL (S3) or a local download path.
 */
export async function getDownloadUrl(storedPath: string, backend: "s3" | "local" = "local", expiresIn = 3600): Promise<string> {
  if (backend === "s3" && S3_BUCKET) {
    const { getSignedUrl } = await import("@aws-sdk/s3-request-presigner");
    const { GetObjectCommand } = await import("@aws-sdk/client-s3");
    const s3 = await getS3();
    return getSignedUrl(s3, new GetObjectCommand({ Bucket: S3_BUCKET, Key: storedPath }), { expiresIn });
  }
  return `file://${storedPath}`;
}

async function writeFile(path: string, buffer: Buffer): Promise<void> {
  const { writeFile: fsWriteFile } = await import("fs/promises");
  await fsWriteFile(path, buffer);
}

export const storageBackend = (): "s3" | "local" => S3_BUCKET ? "s3" : "local";
