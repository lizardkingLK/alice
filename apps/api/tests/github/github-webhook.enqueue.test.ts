import { describe, expect, it, vi } from 'vitest';
import {
  enqueueGithubWebhookViaWorker,
  WorkerEnqueueUnavailableError,
} from '../../src/routes/api/github/github-webhook.enqueue';

const payload = {
  deliveryId: 'del-1',
  event: 'ping',
  receivedAt: '2026-01-01T00:00:00.000Z',
  payload: { zen: 'ok' },
};

describe('enqueueGithubWebhookViaWorker', () => {
  it('POSTs the payload with a Bearer secret and returns the 202 body', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      status: 202,
      json: async () => ({
        accepted: true,
        jobId: 'github-delivery-del-1',
        duplicate: true,
      }),
    });

    const result = await enqueueGithubWebhookViaWorker({
      workerBaseUrl: 'https://worker.example.com/',
      enqueueSecret: 's3cret',
      payload,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(result).toEqual({
      jobId: 'github-delivery-del-1',
      duplicate: true,
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://worker.example.com/internal/jobs/github-webhook',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer s3cret',
        }),
      })
    );
  });

  it('throws WorkerEnqueueUnavailableError on HTTP 503', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      status: 503,
      json: async () => ({ error: 'Job queue is not configured' }),
    });

    await expect(
      enqueueGithubWebhookViaWorker({
        workerBaseUrl: 'http://localhost:5001',
        enqueueSecret: 's3cret',
        payload,
        fetchImpl: fetchImpl as unknown as typeof fetch,
      })
    ).rejects.toBeInstanceOf(WorkerEnqueueUnavailableError);
  });
});
