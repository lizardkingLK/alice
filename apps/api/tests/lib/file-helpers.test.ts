import { beforeEach, describe, expect, it, vi } from 'vitest';

const sendMock = vi.hoisted(() => vi.fn());
const getSignedUrlMock = vi.hoisted(() => vi.fn());
const fetchMock = vi.hoisted(() => vi.fn());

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
  getSignedUrl: getSignedUrlMock,
}));

vi.stubGlobal('fetch', fetchMock);

import {
  assertSafeStorageObjectKey,
  getPublicStorageUrl,
  storageObjectExists,
  storageObjectExistsStrict,
  storagePathFromPublicUrl,
  uploadToStorage,
} from '../../src/lib/file-helpers';

const SIGNED_HEAD_URL =
  'https://mock-r2-account.r2.cloudflarestorage.com/alice-storage-attachments/missing.txt';

describe('file-helpers R2 adapter', () => {
  beforeEach(() => {
    sendMock.mockReset();
    getSignedUrlMock.mockReset();
    fetchMock.mockReset();
    getSignedUrlMock.mockResolvedValue(SIGNED_HEAD_URL);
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

  it('returns false when a signed HEAD probe reports a missing key', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 404 });

    await expect(
      storageObjectExists('alice-storage-attachments', 'missing.txt')
    ).resolves.toBe(false);
    expect(sendMock).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledOnce();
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
    expect(getSignedUrlMock).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses to probe a signed URL whose host is not the R2 API endpoint', async () => {
    getSignedUrlMock.mockResolvedValueOnce('https://example.invalid/secret');

    await expect(
      storageObjectExistsStrict('alice-storage-attachments', 'safe.txt')
    ).rejects.toThrow('Failed to verify uploaded file exists.');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('creates objects with If-None-Match when upsert is disabled', async () => {
    sendMock.mockResolvedValueOnce({});

    await expect(
      uploadToStorage({
        bucket: 'alice-storage-attachments',
        path: 'item-1/file.txt',
        buffer: Buffer.from('hello'),
        contentType: 'text/plain',
      })
    ).resolves.toEqual({ path: 'item-1/file.txt' });

    expect(sendMock).toHaveBeenCalledOnce();
    expect(sendMock.mock.calls[0]?.[0].input).toMatchObject({
      Bucket: 'alice-storage-attachments',
      Key: 'item-1/file.txt',
      IfNoneMatch: '*',
    });
    expect(getSignedUrlMock).not.toHaveBeenCalled();
  });
});
