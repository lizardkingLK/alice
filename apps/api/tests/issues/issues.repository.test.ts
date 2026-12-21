import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  listAccessibleProjectIdsMock,
  findManyMock,
  countMock,
  findFirstMock,
  findUniqueMock,
  upsertMock,
} = vi.hoisted(() => ({
  listAccessibleProjectIdsMock: vi.fn(),
  findManyMock: vi.fn(),
  countMock: vi.fn(),
  findFirstMock: vi.fn(),
  findUniqueMock: vi.fn(),
  upsertMock: vi.fn(),
}));

vi.mock('../../src/lib/project-access', () => ({
  listAccessibleProjectIds: listAccessibleProjectIdsMock,
}));

vi.mock('../../src/lib/prisma', () => ({
  prisma: {
    version_control_issues: {
      findMany: findManyMock,
      count: countMock,
      findFirst: findFirstMock,
      findUnique: findUniqueMock,
      upsert: upsertMock,
    },
  },
}));

import { IssuesRepository } from '../../src/routes/api/issues/issues.repository';

const PROJECT_ID = '22222222-2222-4222-8222-222222222222';
const ISSUE_ID = '44444444-4444-4444-8444-444444444444';
const ACTOR_ID = '11111111-1111-4111-8111-111111111111';

describe('IssuesRepository', () => {
  const repository = new IssuesRepository({} as never);

  beforeEach(() => {
    vi.clearAllMocks();
    listAccessibleProjectIdsMock.mockResolvedValue([PROJECT_ID]);
    findManyMock.mockResolvedValue([]);
    countMock.mockResolvedValue(0);
    findFirstMock.mockResolvedValue(null);
    findUniqueMock.mockResolvedValue(null);
    upsertMock.mockResolvedValue({ id: ISSUE_ID });
  });

  it('returns empty pages when the actor has no accessible projects', async () => {
    const result = await repository.listIssuesPaginated([], {
      page: 2,
      limit: 10,
    });

    expect(result).toEqual({
      data: [],
      totalCount: 0,
      page: 2,
      limit: 10,
      totalPages: 1,
    });
    expect(findManyMock).not.toHaveBeenCalled();
  });

  it('builds filters and paginates with prisma', async () => {
    findManyMock.mockResolvedValue([{ id: ISSUE_ID }]);
    countMock.mockResolvedValue(21);

    const result = await repository.listIssuesPaginated([PROJECT_ID], {
      page: 2,
      limit: 10,
      projectId: PROJECT_ID,
      state: 'open',
      search: 'sync',
      label: 'bug',
      assignee: 'octocat',
    });

    expect(findManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          project_id: { in: [PROJECT_ID] },
          state: 'open',
          title: { contains: 'sync', mode: 'insensitive' },
          labels: { array_contains: [{ name: 'bug' }] },
          assignees: { array_contains: [{ login: 'octocat' }] },
        },
        skip: 10,
        take: 10,
      })
    );
    expect(result.totalCount).toBe(21);
    expect(result.totalPages).toBe(3);
    expect(result.data).toEqual([{ id: ISSUE_ID }]);
  });

  it('scopes detail lookup to accessible projects', async () => {
    await repository.findIssueById(ISSUE_ID, [PROJECT_ID]);

    expect(findFirstMock).toHaveBeenCalledWith({
      where: {
        id: ISSUE_ID,
        project_id: { in: [PROJECT_ID] },
      },
      select: expect.any(Object),
    });
  });

  it('delegates accessible project listing', async () => {
    await repository.listAccessibleProjectIds(ACTOR_ID);
    expect(listAccessibleProjectIdsMock).toHaveBeenCalledWith({}, ACTOR_ID);
  });

  it('upserts from GitHub and skips stale updates', async () => {
    const input = {
      projectId: PROJECT_ID,
      repoOwner: 'acme',
      repoName: 'app',
      issueNumber: 12,
      externalId: '501',
      title: 'Login broken',
      body: 'Steps',
      state: 'open' as const,
      stateReason: null,
      labels: [{ name: 'bug' }],
      assignees: [{ login: 'octocat' }],
      authorLogin: 'octocat',
      htmlUrl: 'https://github.com/acme/app/issues/12',
      githubCreatedAt: new Date('2026-01-01T00:00:00.000Z'),
      githubUpdatedAt: new Date('2026-01-02T00:00:00.000Z'),
    };

    const created = await repository.upsertFromGithub(input);
    expect(created).toEqual({
      id: ISSUE_ID,
      created: true,
      skippedStale: false,
    });
    expect(upsertMock).toHaveBeenCalled();

    findUniqueMock.mockResolvedValue({
      id: ISSUE_ID,
      github_updated_at: new Date('2026-01-03T00:00:00.000Z'),
    });
    upsertMock.mockClear();

    const stale = await repository.upsertFromGithub(input);
    expect(stale).toEqual({
      id: ISSUE_ID,
      created: false,
      skippedStale: true,
    });
    expect(upsertMock).not.toHaveBeenCalled();
  });
});
