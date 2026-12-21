import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GithubSyncIssuePayload } from '@repo/jobs';

const findUnique = vi.fn();
const upsert = vi.fn();
const deleteMany = vi.fn();

vi.mock('../../src/lib/prisma', () => ({
  prisma: {
    version_control_issues: {
      findUnique: (...args: unknown[]) => findUnique(...args),
      upsert: (...args: unknown[]) => upsert(...args),
      deleteMany: (...args: unknown[]) => deleteMany(...args),
    },
  },
}));

import { upsertSyncedIssue } from '../../src/jobs/github/upsert-issue';

const PROJECT_ID = '22222222-2222-4222-8222-222222222222';

function payload(
  overrides: Partial<GithubSyncIssuePayload> = {}
): GithubSyncIssuePayload {
  return {
    deliveryId: 'del-1',
    installationId: 99,
    action: 'opened',
    repoOwner: 'acme',
    repoName: 'app',
    issueNumber: 12,
    externalId: '501',
    title: 'Login broken',
    body: 'Steps',
    state: 'open',
    stateReason: null,
    labels: [{ name: 'bug', color: 'd73a4a' }],
    assignees: [{ login: 'octocat' }],
    authorLogin: 'octocat',
    htmlUrl: 'https://github.com/acme/app/issues/12',
    githubCreatedAt: '2026-01-01T00:00:00.000Z',
    githubUpdatedAt: '2026-01-02T00:00:00.000Z',
    receivedAt: '2026-01-02T00:01:00.000Z',
    ...overrides,
  };
}

describe('upsertSyncedIssue', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    findUnique.mockResolvedValue(null);
    upsert.mockResolvedValue({ id: 'issue-row-1' });
    deleteMany.mockResolvedValue({ count: 1 });
  });

  it('creates a new synced issue row', async () => {
    const result = await upsertSyncedIssue({
      projectId: PROJECT_ID,
      payload: payload(),
    });

    expect(upsert).toHaveBeenCalled();
    expect(result).toEqual({
      id: 'issue-row-1',
      created: true,
      skippedStale: false,
      deleted: false,
    });
  });

  it('skips stale out-of-order updates', async () => {
    findUnique.mockResolvedValue({
      id: 'issue-row-1',
      github_updated_at: new Date('2026-01-03T00:00:00.000Z'),
    });

    const result = await upsertSyncedIssue({
      projectId: PROJECT_ID,
      payload: payload({
        githubUpdatedAt: '2026-01-02T00:00:00.000Z',
      }),
    });

    expect(upsert).not.toHaveBeenCalled();
    expect(result).toEqual({
      id: 'issue-row-1',
      created: false,
      skippedStale: true,
      deleted: false,
    });
  });

  it('deletes on deleted/transferred actions', async () => {
    const result = await upsertSyncedIssue({
      projectId: PROJECT_ID,
      payload: payload({ action: 'deleted' }),
    });

    expect(deleteMany).toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
    expect(result.deleted).toBe(true);
  });
});
