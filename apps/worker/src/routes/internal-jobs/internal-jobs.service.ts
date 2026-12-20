import {
  enqueueGithubWebhookIngest,
  githubWebhookIngestPayloadSchema,
  type GithubWebhookIngestPayload,
} from '@repo/jobs';
import { env } from '../../config/env';
import { verifyEnqueueBearer } from '../../lib/enqueue-secret';

export type GithubWebhookEnqueueOutcome =
  | { status: 202; body: { accepted: true; jobId: string; duplicate: boolean } }
  | { status: 400; body: { error: string } }
  | { status: 401; body: { error: string } }
  | { status: 503; body: { error: string } };

/**
 * Authenticated HTTP producer path: api POSTs a verified GitHub ingest
 * payload; this process writes `github.webhook.ingest` to local Redis.
 */
export async function enqueueGithubWebhookFromApi(input: {
  authorizationHeader: string | undefined;
  body: unknown;
}): Promise<GithubWebhookEnqueueOutcome> {
  const secret = env.WORKER_ENQUEUE_SECRET;
  if (!secret) {
    return {
      status: 503,
      body: { error: 'Job queue is not configured' },
    };
  }

  if (!verifyEnqueueBearer(input.authorizationHeader, secret)) {
    return {
      status: 401,
      body: { error: 'Unauthorized' },
    };
  }

  const redisUrl = env.REDIS_URL;
  if (!redisUrl) {
    return {
      status: 503,
      body: { error: 'Job queue is not configured' },
    };
  }

  const parsed = githubWebhookIngestPayloadSchema.safeParse(input.body);
  if (!parsed.success) {
    return {
      status: 400,
      body: { error: 'Invalid webhook ingest payload' },
    };
  }

  const payload: GithubWebhookIngestPayload = parsed.data;
  const result = await enqueueGithubWebhookIngest(redisUrl, payload);

  return {
    status: 202,
    body: {
      accepted: true,
      jobId: result.jobId,
      duplicate: result.duplicate,
    },
  };
}
