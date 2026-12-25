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
  getPublicStorageUrl,
  storageObjectExists,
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
});
