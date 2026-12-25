import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { IssueDetailRow, IssueListRow } from '@repo/types';
import {
  IssueAccessError,
  IssueGithubNotConfiguredError,
  IssueNotFoundError,
} from '../../src/routes/api/issues/issues.errors';
import type { IssuesRepository } from '../../src/routes/api/issues/issues.repository';
import { IssuesService } from '../../src/routes/api/issues/issues.service';
import type { GithubService } from '../../src/routes/api/github/github.service';

const {
  listAccessibleProjectIdsMock,
  listIssuesPaginatedMock,
  findIssueByIdMock,
  findProjectGithubBindingMock,
  upsertFromGithubMock,
  markSyncErrorMock,
  getValidAccessTokenMock,
  requireUserWithRoleMock,
  fetchMock,
} = vi.hoisted(() => ({
  listAccessibleProjectIdsMock: vi.fn(),
  listIssuesPaginatedMock: vi.fn(),
  findIssueByIdMock: vi.fn(),
  findProjectGithubBindingMock: vi.fn(),
  upsertFromGithubMock: vi.fn(),
  markSyncErrorMock: vi.fn(),
  getValidAccessTokenMock: vi.fn(),
  requireUserWithRoleMock: vi.fn(),
  fetchMock: vi.fn(),
}));

vi.mock('../../src/lib/auth-helpers', () => ({
  requireUserWithRole: requireUserWithRoleMock,
}));

vi.stubGlobal('fetch', fetchMock);

const ACTOR_ID = '11111111-1111-4111-8111-111111111111';
const PROJECT_ID = '22222222-2222-4222-8222-222222222222';
const OTHER_PROJECT_ID = '33333333-3333-4333-8333-333333333333';
const ISSUE_ID = '44444444-4444-4444-8444-444444444444';
const CONNECTION_ID = '55555555-5555-4555-8555-555555555555';

const repository = {
  listAccessibleProjectIds: listAccessibleProjectIdsMock,
  listIssuesPaginated: listIssuesPaginatedMock,
  findIssueById: findIssueByIdMock,
  findProjectGithubBinding: findProjectGithubBindingMock,
  upsertFromGithub: upsertFromGithubMock,
  markSyncError: markSyncErrorMock,
} as unknown as IssuesRepository;

const githubService = {
  getValidAccessToken: getValidAccessTokenMock,
} as unknown as Pick<GithubService, 'getValidAccessToken'>;

const service = new IssuesService(repository, githubService);

function issueRow(overrides: Partial<IssueListRow> = {}): IssueListRow {
  return {
    id: ISSUE_ID,
    project_id: PROJECT_ID,
    work_item_id: null,
    vendor: 'github',
    repo_owner: 'alice-org',
    repo_name: 'alice',
    issue_number: 42,
    external_id: '1001',
    title: 'Sync fails on closed issues',
    body: 'Body',
    state: 'open',
    state_reason: null,
    labels: [{ name: 'bug', color: 'd73a4a' }],
    assignees: [{ login: 'octocat' }],
    author_login: 'octocat',
    html_url: 'https://github.com/alice-org/alice/issues/42',
    github_created_at: new Date('2026-03-01T00:00:00.000Z'),
    github_updated_at: new Date('2026-03-02T00:00:00.000Z'),
    last_synced_at: new Date('2026-03-02T00:00:00.000Z'),
    sync_status: 'synced',
    sync_error: null,
    created_at: new Date('2026-03-01T00:00:00.000Z'),
    updated_at: new Date('2026-03-02T00:00:00.000Z'),
    project: { id: PROJECT_ID, name: 'Alice', key: 'ALICE' },
    ...overrides,
  } as IssueListRow;
}

describe('IssuesService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listAccessibleProjectIdsMock.mockResolvedValue([PROJECT_ID]);
    requireUserWithRoleMock.mockResolvedValue({
      id: ACTOR_ID,
      role: 'manager',
    });
    getValidAccessTokenMock.mockResolvedValue('ghs_test');
    findProjectGithubBindingMock.mockResolvedValue({
      projectId: PROJECT_ID,
      connectionId: CONNECTION_ID,
      repoOwner: 'alice-org',
      repoName: 'alice',
      repo: 'alice-org/alice',
    });
    upsertFromGithubMock.mockResolvedValue({
      id: ISSUE_ID,
      created: true,
      skippedStale: false,
    });
  });

  it('lists issues scoped to accessible projects', async () => {
    const page = {
      data: [issueRow()],
      totalCount: 1,
      page: 1,
      limit: 20,
      totalPages: 1,
    };
    listIssuesPaginatedMock.mockResolvedValue(page);

    const result = await service.listIssuesPaginated(ACTOR_ID, {
      page: 1,
      limit: 20,
      projectId: PROJECT_ID,
      state: 'open',
      search: 'Sync',
      label: 'bug',
      assignee: 'octocat',
    });

    expect(listIssuesPaginatedMock).toHaveBeenCalledWith(
      [PROJECT_ID],
      expect.objectContaining({
        projectId: PROJECT_ID,
        state: 'open',
      })
    );
    expect(result).toEqual(page);
  });

  it('rejects list when projectId is not accessible', async () => {
    await expect(
      service.listIssuesPaginated(ACTOR_ID, {
        page: 1,
        limit: 20,
        projectId: OTHER_PROJECT_ID,
      })
    ).rejects.toBeInstanceOf(IssueAccessError);

    expect(listIssuesPaginatedMock).not.toHaveBeenCalled();
  });

  it('returns an issue detail when accessible', async () => {
    const detail = issueRow() as IssueDetailRow;
    findIssueByIdMock.mockResolvedValue(detail);

    const result = await service.getIssueById(ACTOR_ID, ISSUE_ID);

    expect(findIssueByIdMock).toHaveBeenCalledWith(ISSUE_ID, [PROJECT_ID]);
    expect(result).toEqual(detail);
  });

  it('throws not found when issue is missing or inaccessible', async () => {
    findIssueByIdMock.mockResolvedValue(null);

    await expect(
      service.getIssueById(ACTOR_ID, ISSUE_ID)
    ).rejects.toBeInstanceOf(IssueNotFoundError);
  });

  it('syncs GitHub issues and skips pull requests', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => [
        {
          id: 10,
          number: 1,
          title: 'Real issue',
          body: 'Hello',
          state: 'open',
          state_reason: null,
          html_url: 'https://github.com/alice-org/alice/issues/1',
          user: { login: 'octocat' },
          labels: [{ name: 'bug', color: 'd73a4a' }],
          assignees: [],
          created_at: '2026-03-01T00:00:00Z',
          updated_at: '2026-03-02T00:00:00Z',
        },
        {
          id: 11,
          number: 2,
          title: 'PR as issue',
          state: 'open',
          html_url: 'https://github.com/alice-org/alice/pull/2',
          pull_request: { url: 'https://api.github.com/repos/.../pulls/2' },
        },
      ],
    });

    const result = await service.syncProjectIssuesFromGithub(
      ACTOR_ID,
      PROJECT_ID
    );

    expect(getValidAccessTokenMock).toHaveBeenCalledWith(CONNECTION_ID);
    expect(upsertFromGithubMock).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      projectId: PROJECT_ID,
      repo: 'alice-org/alice',
      fetched: 2,
      upserted: 1,
      skippedStale: 0,
      skippedPullRequests: 1,
    });
  });

  it('rejects sync when GitHub is not configured on the project', async () => {
    findProjectGithubBindingMock.mockResolvedValue(null);

    await expect(
      service.syncProjectIssuesFromGithub(ACTOR_ID, PROJECT_ID)
    ).rejects.toBeInstanceOf(IssueGithubNotConfiguredError);
  });

  it('creates a GitHub issue and persists the response', async () => {
    const detail = issueRow({ title: 'New from Alice' }) as IssueDetailRow;
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        id: 1001,
        number: 42,
        title: 'New from Alice',
        body: 'Hello',
        state: 'open',
        state_reason: null,
        html_url: 'https://github.com/alice-org/alice/issues/42',
        user: { login: 'alice[bot]' },
        labels: [],
        assignees: [],
        created_at: '2026-03-01T00:00:00Z',
        updated_at: '2026-03-01T00:00:00Z',
      }),
    });
    findIssueByIdMock.mockResolvedValue(detail);

    const result = await service.createIssue(ACTOR_ID, {
      projectId: PROJECT_ID,
      title: 'New from Alice',
      body: 'Hello',
      labels: ['bug'],
      assignees: ['octocat'],
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.github.com/repos/alice-org/alice/issues',
      expect.objectContaining({ method: 'POST' })
    );
    expect(upsertFromGithubMock).toHaveBeenCalled();
    expect(result.title).toBe('New from Alice');
  });

  it('maps GitHub assignee validation failures to a readable error', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 422,
      text: async () =>
        JSON.stringify({
          message: 'Validation Failed',
          errors: [
            {
              value: 'Not assigned',
              resource: 'Issue',
              field: 'assignees',
              code: 'invalid',
            },
          ],
          documentation_url:
            'https://docs.github.com/rest/issues/issues#create-an-issue',
        }),
    });

    await expect(
      service.createIssue(ACTOR_ID, {
        projectId: PROJECT_ID,
        title: 'Some issue from the app Alice',
        labels: ['Bug'],
        assignees: ['octocat'],
      })
    ).rejects.toMatchObject({
      name: 'IssueGithubUpstreamError',
      status: 422,
      message:
        'One or more assignees are not valid GitHub users for this repository. Choose people from the assignee list.',
    });
  });

  it('lists assignable GitHub users for a bound project', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => [
        {
          login: 'octocat',
          avatar_url: 'https://avatars.githubusercontent.com/u/1',
        },
        {
          login: 'hubot',
          avatar_url: 'https://avatars.githubusercontent.com/u/2',
        },
      ],
    });

    const result = await service.listAssignableUsers(ACTOR_ID, PROJECT_ID);

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.github.com/repos/alice-org/alice/assignees?per_page=100&page=1',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer ghs_test',
        }),
      })
    );
    expect(result.map((user) => user.login)).toEqual(['hubot', 'octocat']);
  });

  it('updates a GitHub issue and marks sync error on upstream failure', async () => {
    const existing = issueRow() as IssueDetailRow;
    findIssueByIdMock.mockResolvedValue(existing);
    fetchMock.mockResolvedValue({
      ok: false,
      status: 403,
      text: async () => 'forbidden',
    });

    await expect(
      service.updateIssue(ACTOR_ID, ISSUE_ID, { title: 'Renamed' })
    ).rejects.toMatchObject({
      name: 'IssueGithubUpstreamError',
      status: 403,
    });

    expect(markSyncErrorMock).toHaveBeenCalledWith(
      ISSUE_ID,
      'GitHub denied this request. Check that the App has Issues write access on the bound repository.'
    );
  });
});
