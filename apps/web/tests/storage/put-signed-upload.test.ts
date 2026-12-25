import { afterEach, describe, expect, it, vi } from 'vitest';

import { putSignedUpload } from '@/lib/storage/put-signed-upload';

describe('putSignedUpload', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('PUTs the file to the presigned URL with Content-Type', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetchMock);

    const file = new File(['hello'], 'note.txt', { type: 'text/plain' });
    await putSignedUpload(
      {
        signedUrl: 'https://r2.example/upload',
        method: 'PUT',
        headers: { 'Content-Type': 'text/plain' },
      },
      file,
      'text/plain'
    );

    expect(fetchMock).toHaveBeenCalledWith('https://r2.example/upload', {
      method: 'PUT',
      body: file,
      headers: { 'Content-Type': 'text/plain' },
    });
  });
});
