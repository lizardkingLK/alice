import { JOB_KINDS } from './job-kinds.js';
import { enqueueJob, type EnqueueJobResult } from './enqueue.js';
import {
  githubSyncIssueJobId,
  githubSyncIssuePayloadSchema,
  type GithubSyncIssuePayload,
} from './payloads/github-sync-issue.js';

export async function enqueueGithubSyncIssue(
  redisUrl: string,
  rawPayload: GithubSyncIssuePayload
): Promise<EnqueueJobResult> {
  const data = githubSyncIssuePayloadSchema.parse(rawPayload);
  return enqueueJob(redisUrl, {
    name: JOB_KINDS.githubSyncIssue,
    data,
    jobId: githubSyncIssueJobId(data.deliveryId),
  });
}
