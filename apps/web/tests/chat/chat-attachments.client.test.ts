import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatAttachmentFileTypeEnum } from '@repo/types';

const apiFetchMock = vi.hoisted(() => vi.fn());
const putSignedUploadMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/api/api-fetch.mutations.use.client', () => ({
  apiFetch: apiFetchMock,
}));

vi.mock('@/lib/storage/put-signed-upload', () => ({
  putSignedUpload: putSignedUploadMock,
}));

import {
  uploadChatAttachment,
  deleteChatAttachment,
  mintChatAttachmentUrls,
} from '@/app/chat/_services/chat-attachments.client';

describe('chat-attachments.client', () => {
  beforeEach(() => {
    apiFetchMock.mockReset();
    putSignedUploadMock.mockReset();
  });

  describe('uploadChatAttachment', () => {
    it('creates upload session, uploads to signed URL, and finalizes attachment', async () => {
      const mockSession = {
        upload: {
          bucket: 'alice-storage-chat-attachments',
          signedUrl: 'https://r2.example/signed-upload',
          method: 'PUT' as const,
          headers: { 'Content-Type': 'application/json' },
          path: 'chat-attachments/user-1/data.json',
        },
      };

      const mockAttachment = {
        id: 'att-123',
        fileName: 'data.json',
        fileSize: 1024,
        mimeType: 'application/json',
        storagePath: 'chat-attachments/user-1/data.json',
        url: 'https://r2.example/signed/data.json',
        fileType: ChatAttachmentFileTypeEnum.Json,
      };

      apiFetchMock.mockResolvedValueOnce(mockSession).mockResolvedValueOnce({
        success: true,
        attachment: mockAttachment,
      });

      putSignedUploadMock.mockResolvedValueOnce(undefined);

      const file = new File(['{"items":[]}'], 'data.json', {
        type: 'application/json',
      });
      const result = await uploadChatAttachment(file, 'conv-abc');

      expect(apiFetchMock).toHaveBeenNthCalledWith(
        1,
        '/api/v1/chat/attachments/upload-session',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            conversationId: 'conv-abc',
            fileName: 'data.json',
            contentType: 'application/json',
            fileSize: file.size,
          }),
        })
      );

      expect(putSignedUploadMock).toHaveBeenCalledWith(
        mockSession.upload,
        file,
        'application/json'
      );

      expect(apiFetchMock).toHaveBeenNthCalledWith(
        2,
        '/api/v1/chat/attachments/finalize',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            conversationId: 'conv-abc',
            storagePath: 'chat-attachments/user-1/data.json',
            fileName: 'data.json',
            fileSize: file.size,
            mimeType: 'application/json',
          }),
        })
      );

      expect(result).toEqual(mockAttachment);
    });

    it('throws error when the presigned upload fails', async () => {
      const mockSession = {
        upload: {
          bucket: 'alice-storage-chat-attachments',
          signedUrl: 'https://r2.example/signed-upload',
          method: 'PUT' as const,
          headers: { 'Content-Type': 'application/json' },
          path: 'chat-attachments/user-1/data.json',
        },
      };

      apiFetchMock.mockResolvedValueOnce(mockSession);
      putSignedUploadMock.mockRejectedValueOnce(
        new Error('File upload failed.')
      );

      const file = new File(['{"items":[]}'], 'data.json', {
        type: 'application/json',
      });

      await expect(uploadChatAttachment(file)).rejects.toThrow(
        'File upload failed.'
      );
    });
  });

  describe('deleteChatAttachment', () => {
    it('sends DELETE request with attachment id', async () => {
      apiFetchMock.mockResolvedValueOnce({ success: true });

      await deleteChatAttachment('att-123');

      expect(apiFetchMock).toHaveBeenCalledWith(
        '/api/v1/chat/attachments/att-123',
        expect.objectContaining({
          method: 'DELETE',
        })
      );
    });
  });

  describe('mintChatAttachmentUrls', () => {
    it('fetches signed URLs for attachment', async () => {
      const mockSignedUrls = {
        previewUrl: 'https://r2.example/preview',
        downloadUrl: 'https://r2.example/download',
        expiresAt: '2026-09-08T12:00:00.000Z',
      };
      apiFetchMock.mockResolvedValueOnce(mockSignedUrls);

      const urls = await mintChatAttachmentUrls('att-123');
      expect(urls).toEqual(mockSignedUrls);
      expect(apiFetchMock).toHaveBeenCalledWith(
        '/api/v1/chat/attachments/att-123'
      );
    });
  });
});
