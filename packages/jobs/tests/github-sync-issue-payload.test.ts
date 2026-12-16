import { describe, expect, it } from 'vitest';
import {
  githubSyncIssueJobId,
  githubSyncIssuePayloadSchema,
  isStaleGithubIssueUpdate,
} from '../src/payloads/github-sync-issue.js';

describe('github sync issue payload', () => {
  it('builds a stable BullMQ job id from the delivery id', () => {
    expect(githubSyncIssueJobId('del-9')).toBe('github-sync-issue-del-9');
  });

  it('parses a webhook-shaped payload', () => {
    const parsed = githubSyncIssuePayloadSchema.parse({
      deliveryId: 'del-1',
      installationId: 42,
      action: 'opened',
      repoOwner: 'acme',
      repoName: 'app',
      issueNumber: 7,
      externalId: '99',
      title: 'Broken login',
      body: 'Details',
      state: 'open',
      stateReason: null,
      labels: [{ name: 'bug', color: 'd73a4a' }],
      assignees: [{ login: 'octocat' }],
      authorLogin: 'octocat',
      htmlUrl: 'https://github.com/acme/app/issues/7',
      githubCreatedAt: '2026-03-01T00:00:00.000Z',
      githubUpdatedAt: '2026-03-02T00:00:00.000Z',
      receivedAt: '2026-03-02T00:01:00.000Z',
    });

    expect(parsed.issueNumber).toBe(7);
    expect(parsed.labels[0]?.name).toBe('bug');
  });

  it('detects stale and equal-timestamp echo updates', () => {
    expect(
      isStaleGithubIssueUpdate({
        existingUpdatedAt: '2026-03-03T00:00:00.000Z',
        incomingUpdatedAt: '2026-03-02T00:00:00.000Z',
      })
    ).toBe(true);

    expect(
      isStaleGithubIssueUpdate({
        existingUpdatedAt: '2026-03-02T00:00:00.000Z',
        incomingUpdatedAt: '2026-03-02T00:00:00.000Z',
      })
    ).toBe(true);

    expect(
      isStaleGithubIssueUpdate({
        existingUpdatedAt: '2026-03-02T00:00:00.000Z',
        incomingUpdatedAt: '2026-03-03T00:00:00.000Z',
      })
    ).toBe(false);
  });
});
