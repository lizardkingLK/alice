import { describe, expect, it } from 'vitest';
import {
  DEFAULT_JOB_REMOVE_ON_COMPLETE,
  DEFAULT_JOB_REMOVE_ON_FAIL,
  DEFAULT_WORKER_OPTIONS,
} from '../src/bullmq-defaults.js';

describe('BullMQ free-tier defaults', () => {
  it('uses slower idle polling than BullMQ stock settings', () => {
    expect(DEFAULT_WORKER_OPTIONS.stalledInterval).toBeGreaterThanOrEqual(
      5 * 60 * 1000
    );
    expect(DEFAULT_WORKER_OPTIONS.drainDelay).toBeGreaterThanOrEqual(30);
    expect(DEFAULT_WORKER_OPTIONS.concurrency).toBeLessThanOrEqual(2);
  });

  it('keeps a small finished-job retention window', () => {
    expect(DEFAULT_JOB_REMOVE_ON_COMPLETE).toEqual({
      count: 100,
      age: 24 * 60 * 60,
    });
    expect(DEFAULT_JOB_REMOVE_ON_FAIL).toEqual({
      count: 200,
      age: 7 * 24 * 60 * 60,
    });
    expect(DEFAULT_WORKER_OPTIONS.removeOnComplete).toEqual(
      DEFAULT_JOB_REMOVE_ON_COMPLETE
    );
    expect(DEFAULT_WORKER_OPTIONS.removeOnFail).toEqual(
      DEFAULT_JOB_REMOVE_ON_FAIL
    );
  });
});
