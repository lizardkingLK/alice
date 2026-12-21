import { beforeEach, describe, expect, it, vi } from 'vitest';

const { enqueueGithubWebhookViaWorker, mockEnv } = vi.hoisted(() => ({
  enqueueGithubWebhookViaWorker: vi.fn(),
  mockEnv: {
    GITHUB_APP_WEBHOOK_SECRET: 'test-webhook-secret' as string | undefined,
    WORKER_ENQUEUE_URL: 'http://localhost:5001' as string | undefined,
    WORKER_ENQUEUE_SECRET: 'test-enqueue-secret' as string | undefined,
  },
}));

vi.mock('../../src/routes/api/github/github-webhook.enqueue', () => ({
  enqueueGithubWebhookViaWorker: (...args: unknown[]) =>
    enqueueGithubWebhookViaWorker(...args),
  WorkerEnqueueUnavailableError: class WorkerEnqueueUnavailableError extends Error {
    constructor(message: string) {
      super(message);
      this.name = 'WorkerEnqueueUnavailableError';
    }
  },
}));

vi.mock('../../src/config/env', () => ({
  env: mockEnv,
}));

import { ingestGithubWebhook } from '../../src/routes/api/github/github-webhook.ingest';
import { signGithubWebhookBody } from '../../src/routes/api/github/github-webhook-signature';
import { WorkerEnqueueUnavailableError } from '../../src/routes/api/github/github-webhook.enqueue';

describe('ingestGithubWebhook', () => {
  const secret = 'test-webhook-secret';
  const rawBody = Buffer.from(
    JSON.stringify({
      action: 'opened',
      installation: { id: 99 },
      zen: undefined,
    }),
    'utf8'
  );
  const body = JSON.parse(rawBody.toString('utf8')) as unknown;

  beforeEach(() => {
    mockEnv.GITHUB_APP_WEBHOOK_SECRET = 'test-webhook-secret';
    mockEnv.WORKER_ENQUEUE_URL = 'http://localhost:5001';
    mockEnv.WORKER_ENQUEUE_SECRET = 'test-enqueue-secret';
    enqueueGithubWebhookViaWorker.mockReset();
    enqueueGithubWebhookViaWorker.mockResolvedValue({
      jobId: 'github-delivery-del-1',
      duplicate: false,
    });
  });

  it('returns 202 and enqueues on a valid signature', async () => {
    const outcome = await ingestGithubWebhook({
      rawBody,
      signatureHeader: signGithubWebhookBody(rawBody, secret),
      deliveryId: 'del-1',
      event: 'pull_request',
      body,
    });

    expect(outcome.status).toBe(202);
    if (outcome.status === 202) {
      expect(outcome.body).toEqual({
        accepted: true,
        jobId: 'github-delivery-del-1',
        duplicate: false,
      });
    }
    expect(enqueueGithubWebhookViaWorker).toHaveBeenCalledWith(
      expect.objectContaining({
        workerBaseUrl: 'http://localhost:5001',
        enqueueSecret: 'test-enqueue-secret',
        payload: expect.objectContaining({
          deliveryId: 'del-1',
          event: 'pull_request',
          action: 'opened',
          installationId: 99,
          payload: body,
        }),
      })
    );
  });

  it('returns 401 when the signature is invalid', async () => {
    const outcome = await ingestGithubWebhook({
      rawBody,
      signatureHeader: 'sha256=deadbeef',
      deliveryId: 'del-1',
      event: 'pull_request',
      body,
    });

    expect(outcome.status).toBe(401);
    expect(enqueueGithubWebhookViaWorker).not.toHaveBeenCalled();
  });

  it('returns 400 when delivery or event headers are missing', async () => {
    const signed = signGithubWebhookBody(rawBody, secret);

    const missingDelivery = await ingestGithubWebhook({
      rawBody,
      signatureHeader: signed,
      deliveryId: undefined,
      event: 'ping',
      body,
    });
    expect(missingDelivery.status).toBe(400);

    const missingEvent = await ingestGithubWebhook({
      rawBody,
      signatureHeader: signed,
      deliveryId: 'del-1',
      event: undefined,
      body,
    });
    expect(missingEvent.status).toBe(400);
    expect(enqueueGithubWebhookViaWorker).not.toHaveBeenCalled();
  });

  it('returns 503 when worker enqueue env is unset', async () => {
    mockEnv.WORKER_ENQUEUE_URL = undefined;

    const outcome = await ingestGithubWebhook({
      rawBody,
      signatureHeader: signGithubWebhookBody(rawBody, secret),
      deliveryId: 'del-1',
      event: 'pull_request',
      body,
    });

    expect(outcome.status).toBe(503);
    expect(enqueueGithubWebhookViaWorker).not.toHaveBeenCalled();
  });

  it('returns 503 when the worker queue is unavailable', async () => {
    enqueueGithubWebhookViaWorker.mockRejectedValue(
      new WorkerEnqueueUnavailableError('down')
    );

    const outcome = await ingestGithubWebhook({
      rawBody,
      signatureHeader: signGithubWebhookBody(rawBody, secret),
      deliveryId: 'del-1',
      event: 'pull_request',
      body,
    });

    expect(outcome.status).toBe(503);
  });
});
