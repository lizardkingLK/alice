import { describe, expect, it } from 'vitest';
import { parseIssueSyncPayload } from '../../src/jobs/github/parse-issue-event';

describe('parseIssueSyncPayload', () => {
  it('normalizes an issues webhook body', () => {
    const parsed = parseIssueSyncPayload({
      deliveryId: 'del-1',
      event: 'issues',
      action: 'opened',
      installationId: 99,
      receivedAt: '2026-01-01T00:00:00.000Z',
      payload: {
        action: 'opened',
        issue: {
          id: 501,
          number: 12,
          title: 'Login broken',
          body: 'Steps…',
          state: 'open',
          state_reason: null,
          html_url: 'https://github.com/acme/app/issues/12',
          user: { login: 'octocat', avatar_url: 'https://avatars' },
          labels: [{ name: 'bug', color: 'd73a4a', description: 'Defect' }],
          assignees: [{ login: 'hubot', avatar_url: 'https://avatars/hubot' }],
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T01:00:00Z',
        },
        repository: {
          name: 'app',
          owner: { login: 'acme' },
        },
        installation: { id: 99 },
      },
    });

    expect(parsed).toEqual({
      deliveryId: 'del-1',
      installationId: 99,
      action: 'opened',
      repoOwner: 'acme',
      repoName: 'app',
      issueNumber: 12,
      externalId: '501',
      title: 'Login broken',
      body: 'Steps…',
      state: 'open',
      stateReason: null,
      labels: [{ name: 'bug', color: 'd73a4a', description: 'Defect' }],
      assignees: [{ login: 'hubot', avatarUrl: 'https://avatars/hubot' }],
      authorLogin: 'octocat',
      htmlUrl: 'https://github.com/acme/app/issues/12',
      githubCreatedAt: '2026-01-01T00:00:00Z',
      githubUpdatedAt: '2026-01-01T01:00:00Z',
      receivedAt: '2026-01-01T00:00:00.000Z',
    });
  });

  it('skips pull_request masquerading as issues', () => {
    expect(
      parseIssueSyncPayload({
        deliveryId: 'del-2',
        event: 'issues',
        receivedAt: '2026-01-01T00:00:00.000Z',
        payload: {
          action: 'opened',
          issue: {
            number: 3,
            title: 'PR',
            state: 'open',
            html_url: 'https://github.com/acme/app/pull/3',
            pull_request: { url: 'https://api.github.com/…' },
          },
          repository: {
            name: 'app',
            owner: { login: 'acme' },
          },
          installation: { id: 1 },
        },
      })
    ).toBeNull();
  });

  it('returns null when required fields are missing', () => {
    expect(
      parseIssueSyncPayload({
        deliveryId: 'del-3',
        event: 'issues',
        receivedAt: '2026-01-01T00:00:00.000Z',
        payload: { action: 'opened' },
      })
    ).toBeNull();
  });
});
