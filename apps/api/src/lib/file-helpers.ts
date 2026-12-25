import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

import { isR2NotFoundError, publicBaseUrlForBucket, r2Client } from './r2';

export type StorageUploadInput = {
  bucket: string;
  path: string;
  buffer: Buffer;
  contentType: string;
  upsert?: boolean;
};

export type StorageUploadResult = {
  path: string;
};

export const DEFAULT_SIGNED_URL_SECONDS = 60 * 60;
export const DEFAULT_SIGNED_UPLOAD_SECONDS = 60 * 10;

export type CreateSignedUrlOptions = {
  expiresInSeconds?: number;
  /** When set, browser treats the URL as a download (`true` or custom filename). */
  download?: boolean | string;
};

export type CreateSignedUploadUrlOptions = {
  upsert?: boolean;
  contentType?: string;
};

export type SignedStorageUpload = {
  signedUrl: string;
  path: string;
  method: 'PUT';
  headers: {
    'Content-Type': string;
  };
};

/** Sanitize an original filename for Storage object keys. */
export function sanitizeFileName(
  originalName: string,
  fallback = 'file'
): string {
  const base = originalName.split(/[/\\]/).pop() ?? fallback;
  const cleaned = base.replaceAll(/[^\w.-]+/g, '_').slice(0, 120);
  return cleaned.length > 0 ? cleaned : fallback;
}

/** ISO timestamp when a signed URL minted now will expire. */
export function signedUrlExpiresAt(
  expiresInSeconds: number = DEFAULT_SIGNED_URL_SECONDS
): string {
  return new Date(Date.now() + expiresInSeconds * 1000).toISOString();
}

function encodeObjectPath(path: string): string {
  return path
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function contentDisposition(
  download: boolean | string | undefined
): string | undefined {
  if (!download) {
    return undefined;
  }
  if (download === true) {
    return 'attachment';
  }
  const safeName = download.replaceAll(/["\\]/g, '_');
  return `attachment; filename="${safeName}"`;
}

/** Upload a buffer to an R2 bucket. Stateless — safe under concurrent requests. */
export async function uploadToStorage(
  input: StorageUploadInput
): Promise<StorageUploadResult> {
  if (!input.upsert) {
    const exists = await storageObjectExistsStrict(input.bucket, input.path);
    if (exists) {
      console.error('error. storage upload failed: object already exists');
      throw new Error('File upload failed.');
    }
  }

  try {
    await r2Client.send(
      new PutObjectCommand({
        Bucket: input.bucket,
        Key: input.path,
        Body: input.buffer,
        ContentType: input.contentType,
      })
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('error. storage upload failed:', message);
    throw new Error('File upload failed.');
  }

  return { path: input.path };
}

/** Download an object. Returns null when the key is missing. */
export async function downloadStorageObject(
  bucket: string,
  path: string
): Promise<Buffer | null> {
  try {
    const result = await r2Client.send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: path,
      })
    );
    if (!result.Body) {
      return null;
    }
    return Buffer.from(await result.Body.transformToByteArray());
  } catch (error: unknown) {
    if (isR2NotFoundError(error)) {
      return null;
    }
    const message = error instanceof Error ? error.message : String(error);
    console.error('error. storage download failed:', message);
    throw new Error('File download failed.');
  }
}

/** Forever public object URL (public buckets only). */
export function getPublicStorageUrl(bucket: string, path: string): string {
  const baseUrl = publicBaseUrlForBucket(bucket);
  if (!baseUrl) {
    throw new Error('Public URL is not configured for this bucket.');
  }
  return `${baseUrl.replace(/\/$/, '')}/${encodeObjectPath(path)}`;
}

/** Time-limited signed URL (private or public buckets). */
export async function createSignedStorageUrl(
  bucket: string,
  path: string,
  expiresInSecondsOrOptions:
    number | CreateSignedUrlOptions = DEFAULT_SIGNED_URL_SECONDS
): Promise<string> {
  const options =
    typeof expiresInSecondsOrOptions === 'number'
      ? { expiresInSeconds: expiresInSecondsOrOptions }
      : expiresInSecondsOrOptions;
  const expiresIn = options.expiresInSeconds ?? DEFAULT_SIGNED_URL_SECONDS;

  try {
    return await getSignedUrl(
      r2Client,
      new GetObjectCommand({
        Bucket: bucket,
        Key: path,
        ResponseContentDisposition: contentDisposition(options.download),
      }),
      { expiresIn }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('error. failed to create signed URL:', message);
    throw new Error('Failed to create file URL.');
  }
}

/**
 * Presigned PUT URL for browser direct-to-R2 uploads.
 *
 * The URL is created server-side so the client never needs storage admin
 * privileges. The browser must send the same `Content-Type` header.
 */
export async function createSignedStorageUploadUrl(
  bucket: string,
  path: string,
  options: CreateSignedUploadUrlOptions = {}
): Promise<SignedStorageUpload> {
  const contentType = options.contentType ?? 'application/octet-stream';

  try {
    const signedUrl = await getSignedUrl(
      r2Client,
      new PutObjectCommand({
        Bucket: bucket,
        Key: path,
        ContentType: contentType,
      }),
      { expiresIn: DEFAULT_SIGNED_UPLOAD_SECONDS }
    );
    return {
      signedUrl,
      path,
      method: 'PUT',
      headers: { 'Content-Type': contentType },
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('error. failed to create signed upload URL:', message);
    throw new Error('Failed to create upload URL.');
  }
}

/**
 * Whether a Storage object exists. Fails open (returns `true`) on transient
 * errors so a flaky check never wrongly flags a file as missing.
 */
export async function storageObjectExists(
  bucket: string,
  path: string
): Promise<boolean> {
  try {
    await r2Client.send(
      new HeadObjectCommand({
        Bucket: bucket,
        Key: path,
      })
    );
    return true;
  } catch (error: unknown) {
    if (isR2NotFoundError(error)) {
      return false;
    }
    const message = error instanceof Error ? error.message : String(error);
    console.warn('warn. failed to check storage object existence:', message);
    return true;
  }
}

/**
 * Whether a Storage object exists. Fails closed: used when we must guarantee
 * an uploaded object exists before committing DB rows.
 */
export async function storageObjectExistsStrict(
  bucket: string,
  path: string
): Promise<boolean> {
  try {
    await r2Client.send(
      new HeadObjectCommand({
        Bucket: bucket,
        Key: path,
      })
    );
    return true;
  } catch (error: unknown) {
    if (isR2NotFoundError(error)) {
      return false;
    }
    const message = error instanceof Error ? error.message : String(error);
    console.error(
      'error. failed to check storage object exists (strict):',
      message
    );
    throw new Error('Failed to verify uploaded file exists.');
  }
}

/** Best-effort delete of Storage objects. */
export async function removeStorageObjects(
  bucket: string,
  paths: string[]
): Promise<void> {
  if (paths.length === 0) {
    return;
  }

  try {
    await r2Client.send(
      new DeleteObjectsCommand({
        Bucket: bucket,
        Delete: {
          Objects: paths.map((path) => ({ Key: path })),
          Quiet: true,
        },
      })
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn('warn. failed to remove storage objects:', message);
  }
}

/**
 * Extract object path from a forever public Storage URL for this bucket.
 * Accepts current R2 public URLs and legacy Supabase public object URLs.
 */
export function storagePathFromPublicUrl(
  publicUrl: string,
  bucket: string
): string | null {
  const baseUrl = publicBaseUrlForBucket(bucket);
  if (baseUrl) {
    const prefix = `${baseUrl.replace(/\/$/, '')}/`;
    if (publicUrl.startsWith(prefix)) {
      return decodeURIComponent(publicUrl.slice(prefix.length));
    }
  }

  const supabaseMarker = '/storage/v1/object/public/';
  const index = publicUrl.indexOf(supabaseMarker);
  if (index === -1) {
    return null;
  }
  const remainder = publicUrl.slice(index + supabaseMarker.length);
  const slash = remainder.indexOf('/');
  if (slash === -1) {
    return null;
  }
  return decodeURIComponent(remainder.slice(slash + 1));
}
