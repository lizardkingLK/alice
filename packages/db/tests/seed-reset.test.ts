import { describe, expect, it } from 'vitest';

import {
  PRISMA_MIGRATIONS_TABLE,
  buildWipePublicAndAuthSql,
  isMissingStorageBucketError,
  isSeedResetRequested,
} from '../src/seed-reset.js';
import {
  isR2NotFoundError,
  readR2Env,
  SUPABASE_TO_R2_BUCKETS,
} from '../src/r2-storage.js';
import { rewritePublicUrl } from '../src/rewrite-public-storage-url.js';

describe('isSeedResetRequested', () => {
  it('is false by default', () => {
    expect(isSeedResetRequested({}, ['node', 'seed.ts'])).toBe(false);
  });

  it('is true when SEED_RESET=1 or --reset is passed', () => {
    expect(isSeedResetRequested({ SEED_RESET: '1' }, ['node'])).toBe(true);
    expect(isSeedResetRequested({}, ['node', 'seed.ts', '--reset'])).toBe(true);
  });
});

describe('buildWipePublicAndAuthSql', () => {
  it('keeps Prisma history and truncates auth.users', () => {
    const sql = buildWipePublicAndAuthSql();

    expect(sql).toContain(PRISMA_MIGRATIONS_TABLE);
    expect(sql).toContain('TRUNCATE TABLE auth.users CASCADE');
    expect(sql).not.toContain('storage.objects');
  });
});

describe('isMissingStorageBucketError', () => {
  it('matches missing-bucket messages from Storage', () => {
    expect(isMissingStorageBucketError('Bucket not found')).toBe(true);
    expect(isMissingStorageBucketError('The resource does not exist')).toBe(
      true
    );
    expect(isMissingStorageBucketError('Permission denied')).toBe(false);
  });
});

describe('isR2NotFoundError', () => {
  it('matches S3 not-found names and HTTP 404 metadata', () => {
    expect(isR2NotFoundError({ name: 'NotFound' })).toBe(true);
    expect(isR2NotFoundError({ name: 'NoSuchKey' })).toBe(true);
    expect(isR2NotFoundError({ $metadata: { httpStatusCode: 404 } })).toBe(
      true
    );
    expect(isR2NotFoundError({ name: 'AccessDenied' })).toBe(false);
    expect(isR2NotFoundError(null)).toBe(false);
  });
});

describe('readR2Env', () => {
  it('returns null when R2 credentials are incomplete', () => {
    expect(readR2Env({})).toBeNull();
  });

  it('reads account and key material', () => {
    expect(
      readR2Env({
        R2_ACCOUNT_ID: 'acct',
        R2_ACCESS_KEY_ID: 'key',
        R2_SECRET_ACCESS_KEY: 'secret',
      })
    ).toEqual({
      accountId: 'acct',
      accessKeyId: 'key',
      secretAccessKey: 'secret',
      endpoint: undefined,
    });
  });
});

describe('SUPABASE_TO_R2_BUCKETS', () => {
  it('maps all seven underscore bucket names to hyphenated R2 names', () => {
    expect(SUPABASE_TO_R2_BUCKETS).toHaveLength(7);
    expect(SUPABASE_TO_R2_BUCKETS[0]).toEqual({
      supabase: 'alice_storage_attachments',
      r2: 'alice-storage-attachments',
    });
  });
});

describe('rewritePublicUrl', () => {
  const publicBase = 'https://pub-example.r2.dev';

  it('rewrites a legacy Supabase public URL', () => {
    expect(
      rewritePublicUrl(
        'https://xyz.supabase.co/storage/v1/object/public/alice_storage_profile_pictures/user-1/avatar.png',
        'alice_storage_profile_pictures',
        'alice-storage-profile-pictures',
        publicBase
      )
    ).toBe('https://pub-example.r2.dev/user-1/avatar.png');
  });

  it('rewrites a mistaken S3 API URL that included the bucket name', () => {
    expect(
      rewritePublicUrl(
        'https://acct.r2.cloudflarestorage.com/alice-storage-profile-pictures/user-1/avatar.png',
        'alice_storage_profile_pictures',
        'alice-storage-profile-pictures',
        publicBase
      )
    ).toBe('https://pub-example.r2.dev/user-1/avatar.png');
  });
});
