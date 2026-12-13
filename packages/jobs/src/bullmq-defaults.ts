import type { KeepJobs, WorkerOptions } from 'bullmq';

/**
 * Free-tier Upstash + always-on worker: BullMQ polls Redis even when idle.
 * These defaults cut command/bandwidth volume vs BullMQ stock settings.
 *
 * @see https://upstash.com/docs/redis/integrations/bullmq
 * @see https://upstash.com/examples/usingbullwithupstash
 */

/** Keep fewer finished jobs so Redis storage and eviction traffic stay low. */
export const DEFAULT_JOB_REMOVE_ON_COMPLETE: KeepJobs = {
  count: 100,
  age: 24 * 60 * 60,
};

export const DEFAULT_JOB_REMOVE_ON_FAIL: KeepJobs = {
  count: 200,
  age: 7 * 24 * 60 * 60,
};

/**
 * Worker opts tuned for a single long-lived consumer on Upstash Free.
 * - Longer `stalledInterval` → fewer periodic stall sweeps when idle
 * - Longer `drainDelay` → fewer empty-queue long-polls (seconds)
 * - Modest concurrency → fewer parallel lock renewals
 */
export const DEFAULT_WORKER_OPTIONS = {
  concurrency: 2,
  stalledInterval: 5 * 60 * 1000,
  drainDelay: 30,
  lockDuration: 60_000,
  removeOnComplete: DEFAULT_JOB_REMOVE_ON_COMPLETE,
  removeOnFail: DEFAULT_JOB_REMOVE_ON_FAIL,
} as const satisfies Pick<
  WorkerOptions,
  | 'concurrency'
  | 'stalledInterval'
  | 'drainDelay'
  | 'lockDuration'
  | 'removeOnComplete'
  | 'removeOnFail'
>;
