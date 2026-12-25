import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  createSignedStorageUploadUrlMock,
  createSignedStorageUrlMock,
  storageObjectExistsMock,
  storageObjectExistsStrictMock,
  uploadToStorageMock,
  removeStorageObjectsMock,
} = vi.hoisted(() => {
  process.env.GITHUB_ACTIONS = 'true';
  return {
    createSignedStorageUploadUrlMock: vi.fn(),
    createSignedStorageUrlMock: vi.fn(),
    storageObjectExistsMock: vi.fn(),
    storageObjectExistsStrictMock: vi.fn(),
    uploadToStorageMock: vi.fn(),
    removeStorageObjectsMock: vi.fn(),
  };
});

vi.mock('../../src/lib/file-helpers', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../src/lib/file-helpers')>();
  return {
    ...actual,
    createSignedStorageUploadUrl: createSignedStorageUploadUrlMock,
    createSignedStorageUrl: createSignedStorageUrlMock,
    storageObjectExists: storageObjectExistsMock,
    storageObjectExistsStrict: storageObjectExistsStrictMock,
    uploadToStorage: uploadToStorageMock,
    removeStorageObjects: removeStorageObjectsMock,
  };
});

vi.mock('../../src/lib/prisma', () => ({
  prisma: {
    chat_attachments: {
      create: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      findMany: vi.fn(),
    },
    chat_conversations: {
      findFirst: vi.fn(),
    },
  },
}));

import {
  ChatAttachmentsRepository,
  detectChatAttachmentFileType,
} from '../../src/routes/api/chat/chat-attachments.repository';
import { ChatAttachmentFileTypeEnum } from '@repo/types';
import { prisma } from '../../src/lib/prisma';

describe('ChatAttachmentsRepository', () => {
  describe('detectChatAttachmentFileType', () => {
    it('detects json file types', () => {
      expect(
        detectChatAttachmentFileType('items.json', 'application/json')
      ).toBe(ChatAttachmentFileTypeEnum.Json);
      expect(detectChatAttachmentFileType('data.JSON', 'text/plain')).toBe(
        ChatAttachmentFileTypeEnum.Json
      );
    });

    it('detects csv file types', () => {
      expect(detectChatAttachmentFileType('export.csv', 'text/csv')).toBe(
        ChatAttachmentFileTypeEnum.Csv
      );
      expect(
        detectChatAttachmentFileType('sheet.CSV', 'application/octet-stream')
      ).toBe(ChatAttachmentFileTypeEnum.Csv);
    });

    it('detects text file types', () => {
      expect(detectChatAttachmentFileType('notes.txt', 'text/plain')).toBe(
        ChatAttachmentFileTypeEnum.Text
      );
      expect(detectChatAttachmentFileType('README.md', 'text/markdown')).toBe(
        ChatAttachmentFileTypeEnum.Text
      );
    });

    it('detects image file types', () => {
      expect(detectChatAttachmentFileType('diagram.png', 'image/png')).toBe(
        ChatAttachmentFileTypeEnum.Image
      );
    });

    it('detects other file types', () => {
      expect(
        detectChatAttachmentFileType('archive.zip', 'application/zip')
      ).toBe(ChatAttachmentFileTypeEnum.Other);
    });
  });

  describe('upload and delete repository operations', () => {
    let repository: ChatAttachmentsRepository;

    beforeEach(() => {
      vi.clearAllMocks();

      createSignedStorageUploadUrlMock.mockResolvedValue({
        signedUrl: 'https://r2.example/signed-upload-test',
        path: 'test-upload-path',
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
      });
      createSignedStorageUrlMock.mockResolvedValue(
        'https://r2.example/signed-url-test'
      );
      storageObjectExistsMock.mockResolvedValue(true);
      storageObjectExistsStrictMock.mockResolvedValue(true);
      uploadToStorageMock.mockResolvedValue({ path: 'test-path' });
      removeStorageObjectsMock.mockResolvedValue(undefined);

      repository = new ChatAttachmentsRepository({} as never);
    });

    it('creates an upload session', async () => {
      vi.mocked(prisma.chat_conversations.findFirst).mockResolvedValue({
        id: 'conv-1',
      } as never);

      const session = await repository.createUploadSession({
        userId: 'user-uuid-1',
        conversationId: 'conv-1',
        fileName: 'data.json',
        contentType: 'application/json',
        fileSize: 1024,
      });

      expect(session.upload.bucket).toBe('alice-storage-chat-attachments');
      expect(session.upload.signedUrl).toBe(
        'https://r2.example/signed-upload-test'
      );
      expect(session.upload.method).toBe('PUT');
      expect(session.upload.path).toContain('chat-attachments/user-uuid-1/');
    });

    it('rejects image upload sessions before minting a signed URL', async () => {
      await expect(
        repository.createUploadSession({
          userId: 'user-uuid-1',
          fileName: 'board.png',
          contentType: 'image/png',
          fileSize: 2048,
        })
      ).rejects.toThrow(
        'Only JSON (.json) and CSV (.csv) files are supported for work-item import.'
      );
    });

    it('finalizes an upload session and returns ChatAttachmentWire', async () => {
      const mockRecord = {
        id: 'attachment-uuid-1',
        user_id: 'user-uuid-1',
        file_name: 'work-items.json',
        file_size: 1024,
        mime_type: 'application/json',
        storage_path: 'chat-attachments/user-uuid-1/123-work-items.json',
        status: 'active',
      };

      vi.mocked(prisma.chat_attachments.create).mockResolvedValue(
        mockRecord as never
      );

      const result = await repository.finalizeUpload({
        userId: 'user-uuid-1',
        storagePath: 'chat-attachments/user-uuid-1/123-work-items.json',
        fileName: 'work-items.json',
        fileSize: 1024,
        mimeType: 'application/json',
      });

      expect(result.success).toBe(true);
      expect(result.attachment.id).toBe('attachment-uuid-1');
      expect(result.attachment.fileName).toBe('work-items.json');
      expect(result.attachment.fileType).toBe(ChatAttachmentFileTypeEnum.Json);
      expect(result.attachment.url).toBe('https://r2.example/signed-url-test');
      expect(result.attachment.expiresAt).toBeDefined();
      expect(prisma.chat_attachments.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            expires_at: expect.any(Date),
          }),
        })
      );
    });

    it('uploads file via multipart fallback, creates DB record with expires_at, and returns ChatAttachmentWire', async () => {
      const mockRecord = {
        id: 'attachment-uuid-1',
        user_id: 'user-uuid-1',
        file_name: 'work-items.json',
        file_size: 1024,
        mime_type: 'application/json',
        storage_path: 'chat-attachments/user-uuid-1/test.json',
        status: 'active',
      };

      vi.mocked(prisma.chat_attachments.create).mockResolvedValue(
        mockRecord as never
      );

      const result = await repository.uploadAttachment({
        userId: 'user-uuid-1',
        fileName: 'work-items.json',
        fileBuffer: Buffer.from('{"items": []}'),
        mimeType: 'application/json',
        fileSize: 1024,
      });

      expect(result.id).toBe('attachment-uuid-1');
      expect(result.fileName).toBe('work-items.json');
      expect(result.fileType).toBe(ChatAttachmentFileTypeEnum.Json);
      expect(result.url).toBe('https://r2.example/signed-url-test');
      expect(result.expiresAt).toBeDefined();
      expect(prisma.chat_attachments.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            expires_at: expect.any(Date),
          }),
        })
      );
    });

    it('soft deletes (archives) DB record on deleteAttachment and removes storage object', async () => {
      vi.mocked(prisma.chat_attachments.findUnique).mockResolvedValue({
        id: 'attachment-uuid-1',
        user_id: 'user-uuid-1',
        storage_path: 'chat-attachments/user-uuid-1/test.json',
        status: 'active',
      } as never);

      vi.mocked(prisma.chat_attachments.update).mockResolvedValue({} as never);

      const success = await repository.deleteAttachment(
        'user-uuid-1',
        'attachment-uuid-1'
      );
      expect(success).toBe(true);
      expect(prisma.chat_attachments.update).toHaveBeenCalledWith({
        where: { id: 'attachment-uuid-1' },
        data: { status: 'archived' },
      });
    });

    it('throws error when user does not own attachment on delete', async () => {
      vi.mocked(prisma.chat_attachments.findUnique).mockResolvedValue({
        id: 'attachment-uuid-1',
        user_id: 'other-user',
        storage_path: 'path',
        status: 'active',
      } as never);

      await expect(
        repository.deleteAttachment('user-uuid-1', 'attachment-uuid-1')
      ).rejects.toThrow(/Access denied/);
    });

    it('gets attachment by ID and generates new signed URL if expires_at is expired or null', async () => {
      const expiredDate = new Date(Date.now() - 3600 * 1000);
      vi.mocked(prisma.chat_attachments.findFirst).mockResolvedValue({
        id: 'attachment-uuid-1',
        user_id: 'user-uuid-1',
        file_name: 'doc.pdf',
        file_size: 2048,
        mime_type: 'application/pdf',
        storage_path: 'chat-attachments/user-uuid-1/doc.pdf',
        status: 'active',
        expires_at: expiredDate,
      } as never);

      vi.mocked(prisma.chat_attachments.update).mockResolvedValue({} as never);

      const result = await repository.getAttachmentById(
        'user-uuid-1',
        'attachment-uuid-1'
      );

      expect(result).not.toBeNull();
      expect(result?.id).toBe('attachment-uuid-1');
      expect(result?.url).toBe('https://r2.example/signed-url-test');
      expect(result?.previewUrl).toBe('https://r2.example/signed-url-test');
      expect(result?.downloadUrl).toBe('https://r2.example/signed-url-test');
      expect(result?.expiresAt).toBeDefined();
      expect(prisma.chat_attachments.findFirst).toHaveBeenCalledWith({
        where: { id: 'attachment-uuid-1', user_id: 'user-uuid-1' },
      });
      expect(prisma.chat_attachments.update).toHaveBeenCalledWith({
        where: { id: 'attachment-uuid-1' },
        data: { expires_at: expect.any(Date) },
      });
    });

    it('does not return an attachment owned by another user', async () => {
      vi.mocked(prisma.chat_attachments.findFirst).mockResolvedValue(null);

      const result = await repository.getAttachmentById(
        'requesting-user',
        'attachment-uuid-1'
      );

      expect(result).toBeNull();
      expect(prisma.chat_attachments.findFirst).toHaveBeenCalledWith({
        where: {
          id: 'attachment-uuid-1',
          user_id: 'requesting-user',
        },
      });
    });

    it('gets attachment signed URLs and updates expires_at in DB', async () => {
      vi.mocked(prisma.chat_attachments.findUnique).mockResolvedValue({
        id: 'attachment-uuid-1',
        file_name: 'doc.pdf',
        storage_path: 'chat-attachments/user-uuid-1/doc.pdf',
        status: 'active',
        expires_at: new Date(Date.now() - 1000),
      } as never);

      vi.mocked(prisma.chat_attachments.update).mockResolvedValue({} as never);

      const urls =
        await repository.getAttachmentSignedUrls('attachment-uuid-1');

      expect(urls.previewUrl).toBe('https://r2.example/signed-url-test');
      expect(urls.downloadUrl).toBe('https://r2.example/signed-url-test');
      expect(urls.expiresAt).toBeDefined();
      expect(prisma.chat_attachments.update).toHaveBeenCalledWith({
        where: { id: 'attachment-uuid-1' },
        data: { expires_at: expect.any(Date) },
      });
    });

    it('lists attachments by conversation and includes expiresAt', async () => {
      const mockRecord = {
        id: 'attachment-uuid-1',
        user_id: 'user-uuid-1',
        conversation_id: 'conv-1',
        file_name: 'work-items.json',
        file_size: 1024,
        mime_type: 'application/json',
        storage_path: 'chat-attachments/user-uuid-1/test.json',
        status: 'active',
        expires_at: new Date(Date.now() + 3600 * 1000),
      };

      vi.mocked(prisma.chat_attachments.findMany).mockResolvedValue([
        mockRecord as never,
      ]);

      const list = await repository.listAttachmentsByConversation(
        'user-uuid-1',
        'conv-1'
      );

      expect(list).toHaveLength(1);
      expect(list[0]?.id).toBe('attachment-uuid-1');
      expect(list[0]?.url).toBe('https://r2.example/signed-url-test');
      expect(list[0]?.expiresAt).toBeDefined();
    });
  });
});
