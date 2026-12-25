import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

import { env } from '../config/env';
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
  const cleaned = base.replaceAll(/[^A-Za-z0-9._-]+/g, '_').slice(0, 120);
  return cleaned.length > 0 ? cleaned : fallback;
}

const SAFE_STORAGE_BUCKET = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;

/**
 * Rebuild a bucket name from an allowlisted character set.
 * Returning the rebuilt value keeps caller-controlled strings out of S3 calls.
 */
export function assertSafeStorageBucket(bucket: string): string {
  const safeBucket = bucket.replaceAll(/[^a-z0-9-]/g, '');
  if (safeBucket !== bucket || !SAFE_STORAGE_BUCKET.test(safeBucket)) {
    throw new Error('Invalid storage bucket.');
  }
  return safeBucket;
}

/**
 * Rebuild an object key from an allowlisted character set.
 * Call this before any S3 request that uses a caller-supplied key.
 */
export function assertSafeStorageObjectKey(path: string): string {
  if (path.length === 0 || path.length > 1024) {
    throw new Error('Invalid storage object key.');
  }

  const safePath = path
    .split('/')
    .map((segment) => {
      if (segment === '.' || segment === '..') {
        throw new Error('Invalid storage object key.');
      }
      const safeSegment = segment.replaceAll(/[^A-Za-z0-9._-]/g, '');
      if (safeSegment.length === 0 || safeSegment !== segment) {
        throw new Error('Invalid storage object key.');
      }
      return safeSegment;
    })
    .join('/');

  if (safePath !== path) {
    throw new Error('Invalid storage object key.');
  }

  return safePath;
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

function isR2PreconditionFailed(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const candidate = error as {
    name?: string;
    $metadata?: { httpStatusCode?: number };
  };
  return (
    candidate.name === 'PreconditionFailed' ||
    candidate.$metadata?.httpStatusCode === 412
  );
}

/**
 * Probe object metadata through a signed HEAD URL.
 * The request host is allowlisted against the configured R2 API endpoint
 * before `fetch`, which is the S5144-compliant check for outbound URLs.
 */
async function probeStorageObject(
  bucket: string,
  path: string
): Promise<'exists' | 'missing'> {
  const signedUrl = await getSignedUrl(
    r2Client,
    new HeadObjectCommand({
      Bucket: bucket,
      Key: path,
    }),
    { expiresIn: 60 }
  );
  const requestUrl = new URL(signedUrl);
  const allowedHost = new URL(
    env.R2_ENDPOINT ||
      `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`
  ).hostname;
  if (
    requestUrl.protocol !== 'https:' ||
    (requestUrl.hostname !== allowedHost &&
      !requestUrl.hostname.endsWith(`.${allowedHost}`))
  ) {
    throw new Error('Invalid storage request URL.');
  }
  const response = await fetch(requestUrl, { method: 'HEAD' });
  if (response.status === 404) {
    return 'missing';
  }
  if (!response.ok) {
    throw new Error(`Storage probe failed with status ${response.status}`);
  }
  return 'exists';
}

/** Upload a buffer to an R2 bucket. Stateless — safe under concurrent requests. */
export async function uploadToStorage(
  input: StorageUploadInput
): Promise<StorageUploadResult> {
  const bucket = assertSafeStorageBucket(input.bucket);
  const path = assertSafeStorageObjectKey(input.path);

  try {
    await r2Client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: path,
        Body: input.buffer,
        ContentType: input.contentType,
        ...(input.upsert ? {} : { IfNoneMatch: '*' }),
      })
    );
  } catch (error: unknown) {
    if (!input.upsert && isR2PreconditionFailed(error)) {
      console.error('error. storage upload failed: object already exists');
      throw new Error('File upload failed.');
    }
    const message = error instanceof Error ? error.message : String(error);
    console.error('error. storage upload failed:', message);
    throw new Error('File upload failed.');
  }

  return { path };
}

/** Download an object. Returns null when the key is missing. */
export async function downloadStorageObject(
  bucket: string,
  path: string
): Promise<Buffer | null> {
  const safeBucket = assertSafeStorageBucket(bucket);
  const safePath = assertSafeStorageObjectKey(path);

  try {
    const result = await r2Client.send(
      new GetObjectCommand({
        Bucket: safeBucket,
        Key: safePath,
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
  const safeBucket = assertSafeStorageBucket(bucket);
  const safePath = assertSafeStorageObjectKey(path);
  const baseUrl = publicBaseUrlForBucket(safeBucket);
  if (!baseUrl) {
    throw new Error('Public URL is not configured for this bucket.');
  }
  return `${baseUrl.replace(/\/$/, '')}/${encodeObjectPath(safePath)}`;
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
  const safeBucket = assertSafeStorageBucket(bucket);
  const safePath = assertSafeStorageObjectKey(path);

  try {
    return await getSignedUrl(
      r2Client,
      new GetObjectCommand({
        Bucket: safeBucket,
        Key: safePath,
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
  const safeBucket = assertSafeStorageBucket(bucket);
  const safePath = assertSafeStorageObjectKey(path);

  try {
    const signedUrl = await getSignedUrl(
      r2Client,
      new PutObjectCommand({
        Bucket: safeBucket,
        Key: safePath,
        ContentType: contentType,
      }),
      { expiresIn: DEFAULT_SIGNED_UPLOAD_SECONDS }
    );
    return {
      signedUrl,
      path: safePath,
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
  let safeBucket: string;
  let safePath: string;
  try {
    safeBucket = assertSafeStorageBucket(bucket);
    safePath = assertSafeStorageObjectKey(path);
  } catch {
    return false;
  }

  try {
    return (await probeStorageObject(safeBucket, safePath)) === 'exists';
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
  const safeBucket = assertSafeStorageBucket(bucket);
  const safePath = assertSafeStorageObjectKey(path);

  try {
    return (await probeStorageObject(safeBucket, safePath)) === 'exists';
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

  const safeBucket = assertSafeStorageBucket(bucket);
  const safePaths = paths.map((path) => assertSafeStorageObjectKey(path));

  try {
    await r2Client.send(
      new DeleteObjectsCommand({
        Bucket: safeBucket,
        Delete: {
          Objects: safePaths.map((path) => ({ Key: path })),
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
