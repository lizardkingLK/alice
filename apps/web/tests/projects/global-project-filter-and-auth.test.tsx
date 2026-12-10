import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildGlobalFilterHref } from '@/app/board/_helpers/global-filter-href';
import { useBoardFilterActions } from '@/app/board/_hooks/use-board-filter-actions';
import { WorkItemsFilterDialog } from '@/app/work-items/_components/work-item-registry/work-items-filter-dialog';
import { hasActiveWorkItemFilters } from '@/app/work-items/_components/work-item-table/work-item-table-helpers';
import { useCalendarDueDateDrag } from '@/app/calendar/_components/use-calendar-due-date-drag';
import { useBacklogProjectDefaults } from '@/app/backlog/_hooks/use-backlog-project-defaults';
import type { Project } from '@/app/projects/_services/projects.mutations.client';
import type { Sprint } from '@/app/sprints/_services/sprints.mutations.client';

const pushMock = vi.fn();
const redirectMock = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});
const channelMock = vi.fn();
const getDbUserMock = vi.fn();
const listAccessibleProjectIdsMock = vi.fn();
const getProjectMock = vi.fn();
const getProjectIdByKeyMock = vi.fn();
const getAccessibleProjectListMock = vi.fn();
const getProjectMembersByProjectIdsMock = vi.fn();
const getSprintsPaginatedServerMock = vi.fn();
const getWorkItemsMock = vi.fn();

let mockPathname = '/board';
let mockSearch = 'project=all&labels=bug';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, refresh: vi.fn() }),
  usePathname: () => mockPathname,
  useSearchParams: () => new URLSearchParams(mockSearch),
  redirect: (url: string) => redirectMock(url),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({ get: () => undefined })),
}));

vi.mock('@/lib/auth', () => ({
  getDbUser: () => getDbUserMock(),
}));

vi.mock('@/lib/projects/project-workspace-access', () => ({
  listAccessibleProjectIds: (...args: unknown[]) =>
    listAccessibleProjectIdsMock(...args),
}));

vi.mock('@/lib/projects/accessible-project-list', () => ({
  getAccessibleProjectList: (...args: unknown[]) =>
    getAccessibleProjectListMock(...args),
}));

vi.mock('@/app/projects/_services/projects.reads.server', () => ({
  getProject: (...args: unknown[]) => getProjectMock(...args),
  getProjectIdByKey: (...args: unknown[]) => getProjectIdByKeyMock(...args),
  getProjectMembersByProjectIds: (...args: unknown[]) =>
    getProjectMembersByProjectIdsMock(...args),
}));

vi.mock('@/app/sprints/_services/sprints.reads.server', () => ({
  getSprintsPaginatedServer: (...args: unknown[]) =>
    getSprintsPaginatedServerMock(...args),
}));

vi.mock('@/app/work-items/_services/work-items.reads.server', () => ({
  getWorkItems: (...args: unknown[]) => getWorkItemsMock(...args),
}));

vi.mock('@/components/soft-invalidate/soft-invalidate-provider', () => ({
  useSoftInvalidateUserId: () => 'user-1',
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    channel: (name: string) => {
      channelMock(name);
      const ch = { on: () => ch, subscribe: vi.fn() };
      return ch;
    },
    removeChannel: vi.fn(),
  }),
}));

const mockServerSupabaseFrom = () => ({
  select: () => ({
    eq: () => ({
      single: async () => ({ data: { workflow_config: null }, error: null }),
    }),
  }),
});

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    from: mockServerSupabaseFrom,
  })),
}));

vi.mock('@/app/projects/_components/unauthorized-project-route-shell', () => ({
  UnauthorizedProjectRouteShell: ({ parentLabel }: { parentLabel: string }) => (
    <div data-testid="unauthorized-shell">{parentLabel}</div>
  ),
}));

vi.mock('@/app/board/_components/board-workspace', () => ({
  BoardWorkspace: ({ projects }: { projects: Project[] }) => (
    <div data-testid="board-projects">
      {projects.map((project) => project.key).join(',')}
    </div>
  ),
}));

import ProjectDetailsPage from '@/app/projects/[id]/page';
import { BoardData } from '@/app/board/_components/board-data';

describe('Global project filters, routing, and route auth', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPathname = '/board';
    mockSearch = 'project=all&labels=bug';
    getProjectMembersByProjectIdsMock.mockResolvedValue({});
  });

  it('Finding #1: Board handleApplyFilters and handleRemoveAppliedFilter preserve ?project=all, and Board filter dialog hides Project', () => {
    const projects = [
      {
        id: 'proj-a',
        key: 'ALPHA',
        name: 'Alpha',
        status: 'active',
      } as Project,
    ];
    const { result } = renderHook(() =>
      useBoardFilterActions({
        allowAllFilters: true,
        projectsCount: 1,
        projectAllValue: 'all',
        sprintAllValue: 'all',
        activeLabels: ['bug'],
        projectFilterActive: false,
        sprintFilterActive: false,
        hasLabelsFilter: true,
        projectFilterValue: 'all',
        sprintFilterValue: 'all',
        projects,
        sprints: [],
        setSearch: vi.fn(),
        setPriorityFilter: vi.fn(),
        setAssigneeFilter: vi.fn(),
        setProjectFilterValue: vi.fn(),
        setSprintFilterValue: vi.fn(),
        setLabelsFilterValue: vi.fn(),
      })
    );

    act(() => {
      result.current.handleApplyFilters({
        project: 'all',
        sprint: 'all',
        type: 'all',
        assignee: 'all',
        labels: ['ui'],
        priority: 'all',
      });
    });
    expect(pushMock).toHaveBeenCalledWith(
      '/projects/all/board?labels=%5B%22ui%22%5D'
    );

    pushMock.mockClear();
    act(() => {
      result.current.handleRemoveAppliedFilter(['labels:bug']);
    });
    expect(pushMock).toHaveBeenCalledWith('/projects/all/board');

    // WorkItemsFilterDialog filters out Project when isProjectLocked even if visibleFieldIds includes 'project'.
    const idleQuery = {
      value: 'all',
      allValue: 'all',
      setFilter: vi.fn(),
      setValue: vi.fn(),
    };
    render(
      <WorkItemsFilterDialog
        projects={projects}
        projectMembers={[]}
        sprints={[]}
        projectQuery={idleQuery}
        sprintQuery={idleQuery}
        typeQuery={idleQuery}
        assigneeQuery={idleQuery}
        labelsQuery={idleQuery}
        visibleFieldIds={['project', 'sprint', 'labels']}
        isProjectLocked
        isAssigneeLocked
        onApplyFilters={vi.fn()}
        hasActiveFilters={false}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /open filters/i }));
    expect(screen.queryByRole('button', { name: /^Project$/i })).toBeNull();
    expect(
      screen.getByRole('button', { name: /^Sprint$/i })
    ).toBeInTheDocument();
  });

  it('Finding #2: Canonical buildGlobalFilterHref preserves calendar tab, project path, sprint query, and /projects/all', () => {
    expect(
      buildGlobalFilterHref({
        area: 'board',
        projectKey: 'ALPHA',
        sprintSlug: 'sprint-2',
        searchParams: new URLSearchParams('tab=calendar'),
      })
    ).toBe('/projects/ALPHA/board?tab=calendar&sprint=sprint-2');

    expect(
      buildGlobalFilterHref({
        area: 'board',
        projectKey: 'ALPHA',
        sprintSlug: null,
        searchParams: new URLSearchParams('tab=calendar'),
      })
    ).toBe('/projects/ALPHA/board?tab=calendar');

    expect(
      buildGlobalFilterHref({
        area: 'board',
        projectKey: null,
        sprintSlug: null,
        searchParams: new URLSearchParams('tab=calendar'),
        preserveExplicitAll: true,
      })
    ).toBe('/projects/all/board?tab=calendar');
  });

  it('Finding #3: Project Details hub /projects/[id]/page.tsx enforces auth before UUID redirect or metadata retrieval', async () => {
    getDbUserMock.mockResolvedValue({ id: 'user-1' });
    listAccessibleProjectIdsMock.mockResolvedValue(['proj-allowed']);
    getProjectIdByKeyMock.mockResolvedValue('proj-secret');

    const element = await ProjectDetailsPage({
      params: Promise.resolve({ id: '11111111-1111-4111-8111-111111111111' }),
      searchParams: Promise.resolve({}),
    });

    render(element);
    expect(screen.getByTestId('unauthorized-shell')).toHaveTextContent(
      'Projects'
    );
    expect(getProjectMock).not.toHaveBeenCalled();
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it('Finding #4: BoardData retains authorized archived project metadata without dropping it from projects', async () => {
    getDbUserMock.mockResolvedValue({ id: 'user-1', role: 'admin' });
    listAccessibleProjectIdsMock.mockResolvedValue(['proj-active', 'proj-arc']);
    getAccessibleProjectListMock.mockResolvedValue([
      {
        id: 'proj-active',
        key: 'ALPHA',
        name: 'Alpha',
        status: 'active',
        deleted_at: null,
      },
      {
        id: 'proj-arc',
        key: 'OLD',
        name: 'Archived',
        status: 'archived',
        deleted_at: null,
      },
    ]);
    getSprintsPaginatedServerMock.mockResolvedValue({
      sprints: [],
      pagination: { page: 1, limit: 100, totalCount: 0, totalPages: 1 },
    });
    getWorkItemsMock.mockResolvedValue([]);

    const element = await BoardData({
      searchParams: Promise.resolve({ project: 'proj-arc' }),
    });
    render(element);
    expect(screen.getByTestId('board-projects')).toHaveTextContent('ALPHA,OLD');
  });

  it('Finding #5: hasActiveWorkItemFilters excludes global project param and recognizes path-scoped sprintFilterActive', () => {
    expect(
      hasActiveWorkItemFilters({
        searchParams: new URLSearchParams('project=proj-a'),
        isProjectLocked: false,
        isAssigneeLocked: false,
        sprintFilterActive: false,
      })
    ).toBe(false);

    expect(
      hasActiveWorkItemFilters({
        searchParams: new URLSearchParams(''),
        isProjectLocked: false,
        isAssigneeLocked: false,
        sprintFilterActive: true,
      })
    ).toBe(true);
  });

  it('Finding #6: useCalendarDueDateDrag does not subscribe to :all on transitional empty scope unless allowUnscopedAll is true', () => {
    const { rerender } = renderHook(
      ({ allowUnscopedAll }: { allowUnscopedAll: boolean }) =>
        useCalendarDueDateDrag({
          localWorkItems: [],
          setLocalWorkItems: vi.fn(),
          setItemToEdit: vi.fn(),
          userId: 'user-1',
          projectId: null,
          allowUnscopedAll,
        }),
      { initialProps: { allowUnscopedAll: false } }
    );

    expect(channelMock).not.toHaveBeenCalled();

    rerender({ allowUnscopedAll: true });
    expect(channelMock).toHaveBeenCalledWith('calendar-work-items:all');
  });

  it('Finding #7: useBacklogProjectDefaults preserves valid selected sprint on sprints refresh in All Projects mode', () => {
    const sprint1 = {
      id: 'sp-1',
      name: 'Sprint 1',
      project: { id: 'proj-a', name: 'Alpha' },
    } as unknown as Sprint;
    const sprint2 = {
      id: 'sp-2',
      name: 'Sprint 2',
      project: { id: 'proj-b', name: 'Beta' },
    } as unknown as Sprint;

    const { result, rerender } = renderHook(
      ({
        sprints,
        lockedProjectId,
      }: {
        sprints: Sprint[];
        lockedProjectId?: string;
      }) =>
        useBacklogProjectDefaults({
          userId: 'user-1',
          projects: [{ id: 'proj-a', key: 'ALPHA', name: 'Alpha' } as Project],
          sprints,
          lockedProjectId,
        }),
      {
        initialProps: {
          sprints: [sprint1],
          lockedProjectId: undefined as string | undefined,
        },
      }
    );

    act(() => {
      result.current.setSprintFilter('sp-1');
    });
    expect(result.current.sprintFilter).toBe('sp-1');

    // Refreshing sprints list while sp-1 still exists preserves it in All Projects mode.
    rerender({ sprints: [sprint1, sprint2], lockedProjectId: undefined });
    expect(result.current.sprintFilter).toBe('sp-1');

    // Switching to a locked project that does not own sp-1 clears it.
    rerender({ sprints: [sprint1, sprint2], lockedProjectId: 'proj-b' });
    expect(result.current.sprintFilter).toBe('');
  });
});
