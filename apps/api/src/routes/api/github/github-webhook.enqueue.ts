import { z } from 'zod';
import type { GithubWebhookIngestPayload } from '@repo/jobs';

const workerEnqueueSuccessSchema = z.object({
  accepted: z.literal(true),
  jobId: z.string().min(1),
  duplicate: z.boolean(),
});

export type WorkerGithubWebhookEnqueueResult = {
  jobId: string;
  duplicate: boolean;
};

export class WorkerEnqueueUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorkerEnqueueUnavailableError';
  }
}

function enqueueUrl(baseUrl: string): string {
  return `${baseUrl.replace(/\/$/, '')}/internal/jobs/github-webhook`;
}

/**
 * POST a verified GitHub ingest payload to the worker. Redis stays on the
 * worker host; api never opens a BullMQ connection.
 */
export async function enqueueGithubWebhookViaWorker(input: {
  workerBaseUrl: string;
  enqueueSecret: string;
  payload: GithubWebhookIngestPayload;
  fetchImpl?: typeof fetch;
}): Promise<WorkerGithubWebhookEnqueueResult> {
  const fetchFn = input.fetchImpl ?? fetch;
  let response: Response;

  try {
    response = await fetchFn(enqueueUrl(input.workerBaseUrl), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${input.enqueueSecret}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(input.payload),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Worker enqueue request failed';
    throw new WorkerEnqueueUnavailableError(message);
  }

  if (response.status === 503) {
    throw new WorkerEnqueueUnavailableError('Worker job queue is unavailable');
  }

  if (response.status !== 202) {
    throw new Error(
      `error. worker enqueue returned HTTP ${String(response.status)}`
    );
  }

  const json: unknown = await response.json();
  const parsed = workerEnqueueSuccessSchema.safeParse(json);
  if (!parsed.success) {
    throw new Error('error. worker enqueue returned an unexpected body');
  }

  return { jobId: parsed.data.jobId, duplicate: parsed.data.duplicate };
}
