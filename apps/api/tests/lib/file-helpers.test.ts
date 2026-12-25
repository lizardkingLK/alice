import { beforeEach, describe, expect, it, vi } from 'vitest';

const sendMock = vi.hoisted(() => vi.fn());

vi.mock('../../src/lib/r2', () => ({
  r2Client: { send: sendMock },
  isR2NotFoundError: (error: unknown) => {
    if (!error || typeof error !== 'object') {
      return false;
    }
    const candidate = error as {
      name?: string;
      $metadata?: { httpStatusCode?: number };
    };
    return (
      candidate.name === 'NotFound' ||
      candidate.$metadata?.httpStatusCode === 404
    );
  },
  publicBaseUrlForBucket: (bucket: string) =>
    bucket === 'alice-storage-profile-pictures'
      ? 'https://pub-profile-pictures.example'
      : null,
}));

vi.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: vi.fn().mockResolvedValue('https://r2.example/signed'),
}));

import {
  assertSafeStorageObjectKey,
  getPublicStorageUrl,
  storageObjectExists,
  storageObjectExistsStrict,
  storagePathFromPublicUrl,
} from '../../src/lib/file-helpers';

describe('file-helpers R2 adapter', () => {
  beforeEach(() => {
    sendMock.mockReset();
  });

  it('builds a public URL from the configured R2 base', () => {
    expect(
      getPublicStorageUrl('alice-storage-profile-pictures', 'user-1/avatar.png')
    ).toBe('https://pub-profile-pictures.example/user-1/avatar.png');
  });

  it('reads object paths from R2 and legacy Supabase public URLs', () => {
    expect(
      storagePathFromPublicUrl(
        'https://pub-profile-pictures.example/user-1/avatar.png',
        'alice-storage-profile-pictures'
      )
    ).toBe('user-1/avatar.png');
    expect(
      storagePathFromPublicUrl(
        'https://xyz.supabase.co/storage/v1/object/public/alice_storage_profile_pictures/user-1/avatar.png',
        'alice-storage-profile-pictures'
      )
    ).toBe('user-1/avatar.png');
  });

  it('returns false when HeadObject reports a missing key', async () => {
    sendMock.mockRejectedValueOnce({
      name: 'NotFound',
      $metadata: { httpStatusCode: 404 },
    });

    await expect(
      storageObjectExists('alice-storage-attachments', 'missing.txt')
    ).resolves.toBe(false);
  });

  it('accepts nested object keys used by uploads', () => {
    expect(
      assertSafeStorageObjectKey(
        '01c0ca17-b0b7-48c5-87ea-1bd3d0c1453c/1796802167458-avatar.png'
      )
    ).toBe('01c0ca17-b0b7-48c5-87ea-1bd3d0c1453c/1796802167458-avatar.png');
  });

  it('rejects object keys that look like URLs or path traversal', () => {
    expect(() =>
      assertSafeStorageObjectKey('https://example.invalid/secret')
    ).toThrow('Invalid storage object key.');
    expect(() => assertSafeStorageObjectKey('../etc/passwd')).toThrow(
      'Invalid storage object key.'
    );
  });

  it('does not call R2 when a strict existence check gets an unsafe key', async () => {
    await expect(
      storageObjectExistsStrict(
        'alice-storage-attachments',
        'https://example.invalid/secret'
      )
    ).rejects.toThrow('Invalid storage object key.');
    expect(sendMock).not.toHaveBeenCalled();
  });
});
