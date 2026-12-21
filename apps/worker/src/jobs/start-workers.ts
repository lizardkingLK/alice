import { Worker, type Job } from 'bullmq';
import {
  DEFAULT_WORKER_OPTIONS,
  JOB_KINDS,
  QUEUE_NAMES,
  createRedisConnection,
  type GithubSyncBranchPayload,
  type GithubSyncIssuePayload,
  type GithubSyncPullRequestPayload,
  type GithubSyncPushPayload,
  type GithubWebhookIngestPayload,
  type WorkflowRunPayload,
} from '@repo/jobs';
import { env } from '../config/env';
import { handleGithubSyncBranch } from './github-sync-branch';
import { handleGithubSyncIssue } from './github-sync-issue';
import { handleGithubSyncPullRequest } from './github-sync-pull-request';
import { handleGithubSyncPush } from './github-sync-push';
import { handleGithubWebhookIngest } from './github-webhook.ingest';
import { handleWorkflowRun } from './workflow-run';

let defaultWorker: Worker | null = null;

async function processDefaultJob(job: Job): Promise<void> {
  if (job.name === JOB_KINDS.githubWebhookIngest) {
    await handleGithubWebhookIngest(job.data as GithubWebhookIngestPayload);
    return;
  }

  if (job.name === JOB_KINDS.githubSyncPullRequest) {
    await handleGithubSyncPullRequest(job.data as GithubSyncPullRequestPayload);
    return;
  }

  if (job.name === JOB_KINDS.githubSyncPush) {
    await handleGithubSyncPush(job.data as GithubSyncPushPayload);
    return;
  }

  if (job.name === JOB_KINDS.githubSyncBranch) {
    await handleGithubSyncBranch(job.data as GithubSyncBranchPayload);
    return;
  }

  if (job.name === JOB_KINDS.githubSyncIssue) {
    await handleGithubSyncIssue(job.data as GithubSyncIssuePayload);
    return;
  }

  if (job.name === JOB_KINDS.workflowRun) {
    await handleWorkflowRun(job.data as WorkflowRunPayload, job.id);
    return;
  }

  console.warn(
    JSON.stringify({
      msg: 'unknown.job.kind',
      name: job.name,
      id: job.id,
    })
  );
}

/**
 * Start BullMQ consumers when `REDIS_URL` is set. No-op otherwise so the
 * health HTTP server can still boot in environments without a queue.
 */
export function startWorkers(): void {
  if (!env.REDIS_URL) {
    console.log('info. REDIS_URL unset — BullMQ workers not started');
    return;
  }

  if (defaultWorker) {
    return;
  }

  const connection = createRedisConnection(env.REDIS_URL, 'worker');

  // Lean idle polls + smaller retention for host Redis (DEFAULT_WORKER_OPTIONS).
  defaultWorker = new Worker(QUEUE_NAMES.default, processDefaultJob, {
    connection,
    ...DEFAULT_WORKER_OPTIONS,
  });

  defaultWorker.on('failed', (job, error) => {
    console.error(
      JSON.stringify({
        msg: 'job.failed',
        queue: QUEUE_NAMES.default,
        name: job?.name,
        id: job?.id,
        error: error.message,
      })
    );
  });

  console.log(
    JSON.stringify({
      msg: 'bullmq.worker.started',
      queue: QUEUE_NAMES.default,
      concurrency: DEFAULT_WORKER_OPTIONS.concurrency,
      stalledIntervalMs: DEFAULT_WORKER_OPTIONS.stalledInterval,
      drainDelaySec: DEFAULT_WORKER_OPTIONS.drainDelay,
    })
  );
}
