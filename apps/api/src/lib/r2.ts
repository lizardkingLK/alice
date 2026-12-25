import { createR2Client } from '@repo/db/r2';

import { env } from '../config/env';

export { isR2NotFoundError } from '@repo/db/r2';

/**
 * Cloudflare R2 client (S3 API). Checksums are request-only so R2 accepts
 * PutObject from AWS SDK v3 defaults.
 */
export const r2Client = createR2Client({
  accountId: env.R2_ACCOUNT_ID,
  accessKeyId: env.R2_ACCESS_KEY_ID,
  secretAccessKey: env.R2_SECRET_ACCESS_KEY,
  endpoint: env.R2_ENDPOINT || undefined,
});

export function publicBaseUrlForBucket(bucket: string): string | null {
  if (bucket === env.STORAGE_BUCKET_PROFILE_PICTURES) {
    return env.R2_PUBLIC_BASE_URL_PROFILE_PICTURES;
  }
  if (bucket === env.STORAGE_BUCKET_PROFILE_COVERS) {
    return env.R2_PUBLIC_BASE_URL_PROFILE_COVERS;
  }
  if (bucket === env.STORAGE_BUCKET_PROJECT_LOGOS) {
    return env.R2_PUBLIC_BASE_URL_PROJECT_LOGOS;
  }
  if (bucket === env.STORAGE_BUCKET_PROJECT_COVERS) {
    return env.R2_PUBLIC_BASE_URL_PROJECT_COVERS;
  }
  return null;
}
