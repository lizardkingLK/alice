import type { IssueListItem } from '@/app/issues/_types/issues.types';

export const issueFactory = {
  build(overrides: Partial<IssueListItem> = {}): IssueListItem {
    return {
      id: '85d283e5-bf94-4ae0-8773-e8e531267841',
      project_id: 'proj-this',
      work_item_id: null,
      vendor: 'github',
      repo_owner: 'lizardkingLK',
      repo_name: 'alice',
      issue_number: 711,
      external_id: '7176890528',
      title: 'Create a read replica of the primary db for charts data',
      body: '- To optimize queries for fast retrieval with rollup tables\n- Or create a optimized schema as a separate db for charts',
      state: 'open',
      state_reason: null,
      labels: [{ name: 'enhancement', color: 'a2eeef' }],
      assignees: [{ login: 'lizardkingLK' }],
      author_login: 'lizardkingLK',
      html_url: 'https://github.com/lizardkingLK/alice/issues/711',
      github_created_at: '2026-12-22T06:45:35.000Z',
      github_updated_at: '2026-12-22T06:45:35.000Z',
      last_synced_at: '2026-12-22T06:45:37.000Z',
      sync_status: 'synced',
      sync_error: null,
      created_at: '2026-12-22T06:45:37.000Z',
      updated_at: '2026-12-22T06:45:37.000Z',
      project: { id: 'proj-this', name: 'Alice', key: 'THIS' },
      ...overrides,
    };
  },
};
