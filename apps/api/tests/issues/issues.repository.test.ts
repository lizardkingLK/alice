import { beforeEach, describe, expect, it, vi } from 'vitest';

const { listAccessibleProjectIdsMock, findManyMock, countMock, findFirstMock } =
  vi.hoisted(() => ({
    listAccessibleProjectIdsMock: vi.fn(),
    findManyMock: vi.fn(),
    countMock: vi.fn(),
    findFirstMock: vi.fn(),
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
});
