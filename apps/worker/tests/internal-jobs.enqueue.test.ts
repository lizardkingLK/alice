import { beforeEach, describe, expect, it, vi } from 'vitest';

const enqueueGithubWebhookIngest = vi.fn();

vi.mock('@repo/jobs', async () => {
  const actual =
    await vi.importActual<typeof import('@repo/jobs')>('@repo/jobs');
  return {
    ...actual,
    enqueueGithubWebhookIngest: (...args: unknown[]) =>
      enqueueGithubWebhookIngest(...args),
  };
});

vi.mock('../src/config/env', () => ({
  env: {
    REDIS_URL: 'redis://localhost:6379',
    WORKER_ENQUEUE_SECRET: 'test-enqueue-secret',
  },
}));

import { enqueueGithubWebhookFromApi } from '../src/routes/internal-jobs/internal-jobs.service';
import { verifyEnqueueBearer } from '../src/lib/enqueue-secret';

const validBody = {
  deliveryId: 'del-1',
  event: 'ping',
  receivedAt: '2026-01-01T00:00:00.000Z',
  payload: { zen: 'ok' },
};

describe('verifyEnqueueBearer', () => {
  it('accepts a matching Bearer token', () => {
    expect(
      verifyEnqueueBearer('Bearer test-enqueue-secret', 'test-enqueue-secret')
    ).toBe(true);
  });

  it('rejects missing or wrong tokens', () => {
    expect(verifyEnqueueBearer(undefined, 'test-enqueue-secret')).toBe(false);
    expect(verifyEnqueueBearer('Bearer other', 'test-enqueue-secret')).toBe(
      false
    );
  });
});

describe('enqueueGithubWebhookFromApi', () => {
  beforeEach(() => {
    enqueueGithubWebhookIngest.mockReset().mockResolvedValue({
      jobId: 'github-delivery-del-1',
      duplicate: false,
    });
  });

  it('returns 401 without a valid Bearer secret', async () => {
    const outcome = await enqueueGithubWebhookFromApi({
      authorizationHeader: 'Bearer wrong',
      body: validBody,
    });
    expect(outcome.status).toBe(401);
    expect(enqueueGithubWebhookIngest).not.toHaveBeenCalled();
  });

  it('returns 400 for an invalid payload', async () => {
    const outcome = await enqueueGithubWebhookFromApi({
      authorizationHeader: 'Bearer test-enqueue-secret',
      body: { event: 'ping' },
    });
    expect(outcome.status).toBe(400);
    expect(enqueueGithubWebhookIngest).not.toHaveBeenCalled();
  });

  it('returns 202 and enqueues a valid payload', async () => {
    const outcome = await enqueueGithubWebhookFromApi({
      authorizationHeader: 'Bearer test-enqueue-secret',
      body: validBody,
    });
    expect(outcome.status).toBe(202);
    if (outcome.status === 202) {
      expect(outcome.body).toEqual({
        accepted: true,
        jobId: 'github-delivery-del-1',
        duplicate: false,
      });
    }
    expect(enqueueGithubWebhookIngest).toHaveBeenCalledWith(
      'redis://localhost:6379',
      expect.objectContaining({ deliveryId: 'del-1', event: 'ping' })
    );
  });

  it('returns duplicate true from the queue helper', async () => {
    enqueueGithubWebhookIngest.mockResolvedValue({
      jobId: 'github-delivery-del-1',
      duplicate: true,
    });
    const outcome = await enqueueGithubWebhookFromApi({
      authorizationHeader: 'Bearer test-enqueue-secret',
      body: validBody,
    });
    expect(outcome.status).toBe(202);
    if (outcome.status === 202) {
      expect(outcome.body.duplicate).toBe(true);
    }
  });
});
