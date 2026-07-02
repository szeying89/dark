import { mkdirSync } from "fs";
import { join, resolve, sep } from "path";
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

// Extensions accepted for upload (matches the UI's advertised types).
export const ALLOWED_EXTENSIONS = new Set([
  "drawio", "pdf", "md", "txt", "png", "jpg", "jpeg", "svg", "mmd", "json", "yaml", "yml",
]);

/**
 * Extracts and sanitizes a file extension. Rejects anything not on the
 * allowlist — the extension is user-controlled and flows into paths/keys.
 */
export function safeExtension(originalName: string): string {
  const raw = originalName.split(".").pop()?.toLowerCase() ?? "";
  const ext = raw.replace(/[^a-z0-9]/g, "").slice(0, 8);
  if (!ext || !ALLOWED_EXTENSIONS.has(ext)) {
    const err = new Error(`File type not allowed: .${raw || "(none)"}`);
    (err as any).statusCode = 400;
    (err as any).expose = true;
    throw err;
  }
  return ext;
}

// RFC 5987 encoding for the Content-Disposition filename (header injection guard).
function encodeDispositionFilename(name: string): string {
  const fallback = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\;]/g, "_").slice(0, 120);
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(name).slice(0, 300)}`;
}

/**
 * Stores a file buffer. Returns a path string suitable for saving to DB.
 */
export async function storeFile(
  buffer: Buffer,
  originalName: string,
  folder: string = "uploads"
): Promise<StoredFile> {
  const ext = safeExtension(originalName);
  const safeFolder = folder.replace(/\.\./g, "").replace(/[^a-zA-Z0-9/_-]/g, "");
  const key = `${safeFolder}/${randomUUID()}.${ext}`;

  if (S3_BUCKET) {
    const { PutObjectCommand } = await import("@aws-sdk/client-s3");
    const s3 = await getS3();
    await s3.send(new PutObjectCommand({
      Bucket: S3_BUCKET,
      Key: key,
      Body: buffer,
      ContentDisposition: encodeDispositionFilename(originalName),
    }));
    const url = `https://${S3_BUCKET}.s3.${process.env.AWS_REGION ?? "us-east-1"}.amazonaws.com/${key}`;
    return { path: key, url, backend: "s3" };
  }

  // Local disk fallback — containment check guards against traversal
  const dir = resolve(UPLOAD_DIR, safeFolder);
  const base = resolve(UPLOAD_DIR);
  if (dir !== base && !dir.startsWith(base + sep)) {
    throw new Error("Resolved upload path escapes UPLOAD_DIR");
  }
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
  const base = resolve(UPLOAD_DIR);
  const target = resolve(storedPath);
  if (target !== base && !target.startsWith(base + sep)) {
    throw new Error("Stored path escapes UPLOAD_DIR");
  }
  const { readFile } = await import("fs/promises");
  return readFile(target);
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
