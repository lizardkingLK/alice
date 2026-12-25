import { describe, expect, it } from 'vitest';
import {
  createIssueBodySchema,
  listIssueAssigneesQuerySchema,
  listIssuesQuerySchema,
  syncProjectIssuesBodySchema,
  syncProjectIssuesResultSchema,
  updateIssueBodySchema,
} from '@repo/types';

describe('listIssuesQuerySchema', () => {
  it('applies defaults and accepts filters', () => {
    const parsed = listIssuesQuerySchema.parse({
      projectId: '22222222-2222-4222-8222-222222222222',
      state: 'closed',
      search: ' login ',
      label: 'bug',
      assignee: 'octocat',
    });

    expect(parsed).toEqual({
      page: 1,
      limit: 20,
      projectId: '22222222-2222-4222-8222-222222222222',
      state: 'closed',
      search: 'login',
      label: 'bug',
      assignee: 'octocat',
    });
  });

  it('rejects invalid state values', () => {
    const result = listIssuesQuerySchema.safeParse({ state: 'merged' });
    expect(result.success).toBe(false);
  });

  it('treats empty optional strings as undefined', () => {
    const parsed = listIssuesQuerySchema.parse({
      projectId: '',
      state: '',
      search: '',
      label: '',
      assignee: '',
    });

    expect(parsed.projectId).toBeUndefined();
    expect(parsed.state).toBeUndefined();
    expect(parsed.search).toBeUndefined();
    expect(parsed.label).toBeUndefined();
    expect(parsed.assignee).toBeUndefined();
  });
});

describe('syncProjectIssues schemas', () => {
  it('accepts a projectId body', () => {
    const parsed = syncProjectIssuesBodySchema.parse({
      projectId: '22222222-2222-4222-8222-222222222222',
    });
    expect(parsed.projectId).toBe('22222222-2222-4222-8222-222222222222');
  });

  it('parses a sync result payload', () => {
    const parsed = syncProjectIssuesResultSchema.parse({
      projectId: '22222222-2222-4222-8222-222222222222',
      repo: 'acme/app',
      fetched: 2,
      upserted: 1,
      skippedStale: 0,
      skippedPullRequests: 1,
    });
    expect(parsed.upserted).toBe(1);
  });
});

describe('create/update issue schemas', () => {
  it('accepts a create body', () => {
    const parsed = createIssueBodySchema.parse({
      projectId: '22222222-2222-4222-8222-222222222222',
      title: ' Broken login ',
      body: 'Steps',
      labels: ['bug'],
      assignees: ['octocat'],
    });
    expect(parsed.title).toBe('Broken login');
  });

  it('rejects display placeholders as assignees', () => {
    const result = createIssueBodySchema.safeParse({
      projectId: '22222222-2222-4222-8222-222222222222',
      title: 'Broken login',
      assignees: ['Not assigned'],
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toContain('GitHub usernames');
    }
  });

  it('requires a project id to list assignees', () => {
    expect(listIssueAssigneesQuerySchema.safeParse({}).success).toBe(false);
    expect(
      listIssueAssigneesQuerySchema.parse({
        projectId: '22222222-2222-4222-8222-222222222222',
      }).projectId
    ).toBe('22222222-2222-4222-8222-222222222222');
  });

  it('requires at least one update field', () => {
    expect(updateIssueBodySchema.safeParse({}).success).toBe(false);
    expect(
      updateIssueBodySchema.parse({ state: 'closed', stateReason: 'completed' })
    ).toEqual({ state: 'closed', stateReason: 'completed' });
  });
});
