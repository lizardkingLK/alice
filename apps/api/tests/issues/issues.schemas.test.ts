import { describe, expect, it } from 'vitest';
import {
  listIssuesQuerySchema,
  syncProjectIssuesBodySchema,
  syncProjectIssuesResultSchema,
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
