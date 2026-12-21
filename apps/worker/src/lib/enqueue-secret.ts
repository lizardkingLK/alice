import { timingSafeEqual } from 'node:crypto';

const BEARER_PREFIX = 'Bearer ';

/**
 * Compare `Authorization: Bearer <secret>` with the configured enqueue secret.
 * Timing-safe; length mismatch returns false without throwing.
 */
export function verifyEnqueueBearer(
  authorizationHeader: string | undefined,
  secret: string
): boolean {
  if (!authorizationHeader?.startsWith(BEARER_PREFIX)) {
    return false;
  }

  const provided = authorizationHeader.slice(BEARER_PREFIX.length);
  const expectedBuf = Buffer.from(secret, 'utf8');
  const providedBuf = Buffer.from(provided, 'utf8');

  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }

  return timingSafeEqual(expectedBuf, providedBuf);
}
