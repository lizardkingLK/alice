import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SidebarProvider } from '@repo/ui/components/ui/sidebar';
import { TooltipProvider } from '@repo/ui/components/ui/tooltip';
import { resolveGlobalProjectSelection } from '@/lib/projects/resolve-global-project';
import { GlobalProjectProvider } from '@/components/projects/global-project-provider';
import { SidebarProjectSwitcher } from '@/app/dashboard/_components/sidebar-project-switcher';
import { BacklogFilterDialog } from '@/app/backlog/_components/backlog-filter-dialog';
import { useBoardFilterActions } from '@/app/board/_hooks/use-board-filter-actions';
import { useDebouncedSearch } from '@/hooks/use-debounced-search';
import { useBoardWorkItemsRealtime } from '@/app/board/_hooks/use-board-work-items-realtime';
import { encodeGlobalProjectCookie } from '@/lib/projects/global-project-cookie';
import type { Project } from '@/app/projects/_services/projects.mutations.client';
import type { Sprint } from '@/app/sprints/_services/sprints.mutations.client';

const pushMock = vi.fn();
const refreshMock = vi.fn();
const redirectMock = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});
const notFoundMock = vi.fn(() => {
  throw new Error('NEXT_NOT_FOUND');
});
let mockPathname = '/board/projects/ALPHA';
let mockSearch = 'labels=bug';

const getDbUserMock = vi.fn();
const listAccessibleProjectIdsMock = vi.fn();
const getProjectMock = vi.fn();
const getProjectIdByKeyMock = vi.fn();
const getSprintByProjectSlugMock = vi.fn();
const channelMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, refresh: refreshMock }),
  usePathname: () => mockPathname,
  useSearchParams: () => new URLSearchParams(mockSearch),
  redirect: (url: string) => redirectMock(url),
  notFound: () => notFoundMock(),
}));

vi.mock('@/lib/auth', () => ({
  getDbUser: () => getDbUserMock(),
}));

vi.mock('@/lib/projects/project-workspace-access', () => ({
  listAccessibleProjectIds: (...args: unknown[]) =>
    listAccessibleProjectIdsMock(...args),
}));

vi.mock('@/app/projects/_services/projects.reads.server', () => ({
  getProject: (...args: unknown[]) => getProjectMock(...args),
  getProjectIdByKey: (...args: unknown[]) => getProjectIdByKeyMock(...args),
}));

vi.mock('@/app/sprints/_services/sprints.reads.server', () => ({
  getSprint: vi.fn(),
  getSprintByProjectSlug: (...args: unknown[]) =>
    getSprintByProjectSlugMock(...args),
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    channel: (name: string) => {
      channelMock(name);
      const ch = {
        on: () => ch,
        subscribe: vi.fn(),
      };
      return ch;
    },
    removeChannel: vi.fn(),
  }),
}));

import { resolveGlobalFilterPath } from '@/app/board/_helpers/resolve-global-filter-path';
import { resolveProjectPathParam } from '@/app/projects/_helpers/resolve-project-path';

describe('Global project scoping, archived projects, and realtime guards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPathname = '/board/projects/ALPHA';
    mockSearch = 'labels=bug';
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('Finding #1: Board Clear all resets local filters while preserving active project and explicit All Projects', () => {
    const projects = [{ id: 'proj-a', key: 'ALPHA', name: 'Alpha' } as Project];
    const { result } = renderHook(() =>
      useBoardFilterActions({
        allowAllFilters: true,
        projectsCount: 1,
        projectAllValue: 'all',
        sprintAllValue: 'all',
        activeLabels: ['bug'],
        projectFilterActive: true,
        sprintFilterActive: false,
        hasLabelsFilter: true,
        projectFilterValue: 'proj-a',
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
      result.current.handleClearFilters();
    });
    expect(pushMock).toHaveBeenCalledWith('/projects/ALPHA/board');

    // Explicit All Projects is preserved on Clear all.
    pushMock.mockClear();
    mockPathname = '/board';
    mockSearch = 'project=all&labels=bug';

    const allHook = renderHook(() =>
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
      allHook.result.current.handleClearFilters();
    });
    expect(pushMock).toHaveBeenCalledWith('/projects/all/board');
  });

  it('Finding #2: Authorized archived project renders archived state in switcher without false No access, while excluded from active list and cookies', () => {
    const active = [{ id: 'proj-a', key: 'ALPHA', name: 'Alpha' }];
    const authorized = [
      ...active,
      { id: 'proj-arc', key: 'OLD', name: 'Archived Core' },
    ];

    const state = resolveGlobalProjectSelection({
      userId: 'user-1',
      accessibleActiveProjects: active,
      accessibleAuthorizedProjects: authorized,
      rawCookie: encodeGlobalProjectCookie({
        userId: 'user-1',
        projectId: 'proj-arc',
      }),
      routeScope: { kind: 'project', projectKey: 'OLD' },
    });

    expect(state.isExplicitRouteUnauthorized).toBe(false);
    expect(state.isActiveProjectArchived).toBe(true);
    expect(state.activeProject).toEqual({
      id: 'proj-arc',
      key: 'OLD',
      name: 'Archived Core',
    });
    expect(state.projects).toEqual(active);
    expect(state.savedProjectId).toBeNull();
    expect(state.shouldClearStaleCookie).toBe(true);

    render(
      <TooltipProvider>
        <GlobalProjectProvider userId="user-1" initialState={state}>
          <SidebarProvider>
            <SidebarProjectSwitcher />
          </SidebarProvider>
        </GlobalProjectProvider>
      </TooltipProvider>
    );

    expect(
      screen.getByRole('button', { name: /Project switcher: Archived Core/i })
    ).toBeInTheDocument();
    expect(screen.getByText('OLD · Archived')).toBeInTheDocument();
    expect(screen.queryByText('No access')).toBeNull();
  });

  it('Finding #4: Unauthorized routes do not redirect UUID->key, probe sprint slugs, or call getProject', async () => {
    getDbUserMock.mockResolvedValue({ id: 'user-1' });
    listAccessibleProjectIdsMock.mockResolvedValue(['proj-allowed']);
    getProjectIdByKeyMock.mockResolvedValue('proj-secret');

    const uuidResult = await resolveGlobalFilterPath({
      area: 'board',
      rawProjectKey: '11111111-1111-4111-8111-111111111111',
      rawSprintSlug: 'sprint-1',
    });
    expect(uuidResult.authorized).toBe(false);
    expect(getProjectMock).not.toHaveBeenCalled();
    expect(redirectMock).not.toHaveBeenCalled();

    const keyResult = await resolveGlobalFilterPath({
      area: 'board',
      rawProjectKey: 'secret',
      rawSprintSlug: 'nonexistent-sprint',
    });
    expect(keyResult.authorized).toBe(false);
    expect(getSprintByProjectSlugMock).not.toHaveBeenCalled();
    expect(redirectMock).not.toHaveBeenCalled();
    expect(notFoundMock).not.toHaveBeenCalled();

    const nestedResult = await resolveProjectPathParam({
      rawParam: 'SECRET',
      area: 'board',
    });
    expect(nestedResult.authorized).toBe(false);
    expect(nestedResult.project).toBeNull();
    expect(getProjectMock).not.toHaveBeenCalled();
  });

  it('Finding #5: BacklogFilterDialog sprint selection does not silently mutate projectFilter in All Projects mode', () => {
    const onApplyFilters = vi.fn();
    render(
      <BacklogFilterDialog
        projects={[{ id: 'proj-a', key: 'ALPHA', name: 'Alpha' } as Project]}
        sprints={[
          {
            id: 'sp-1',
            name: 'Sprint 1',
            status: 'active',
            project: { id: 'proj-a', name: 'Alpha' },
          } as unknown as Sprint,
        ]}
        projectMembers={[]}
        projectFilter="all"
        sprintFilter=""
        assigneeFilter="all"
        priorityFilter="all"
        hasActiveFilters={false}
        onApplyFilters={onApplyFilters}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /filter/i }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Sprint 1' }));
    fireEvent.click(screen.getByRole('button', { name: /^Okay$/i }));

    expect(onApplyFilters).toHaveBeenCalledWith(
      expect.objectContaining({
        project: 'all',
        sprint: 'sp-1',
      })
    );
  });

  it('Finding #6: useBoardWorkItemsRealtime does not subscribe to :all unless allowUnscopedAll is explicitly true', () => {
    const { rerender } = renderHook(
      ({ allowUnscopedAll }: { allowUnscopedAll: boolean }) =>
        useBoardWorkItemsRealtime({
          enabled: true,
          prefs: { syncMode: 'realtime', subscribeStatusEvents: true },
          projectId: null,
          allowUnscopedAll,
          onRow: vi.fn(),
        }),
      { initialProps: { allowUnscopedAll: false } }
    );

    expect(channelMock).not.toHaveBeenCalled();

    rerender({ allowUnscopedAll: true });
    expect(channelMock).toHaveBeenCalledWith('board-work-items:all');
  });

  it('Finding #7: useDebouncedSearch syncs external initialSearch resets and cancels pending debounce', () => {
    vi.useFakeTimers();
    mockPathname = '/work-items';
    mockSearch = '';

    const { result, rerender } = renderHook(
      ({ initialSearch }: { initialSearch: string }) =>
        useDebouncedSearch(initialSearch, 400),
      { initialProps: { initialSearch: '' } }
    );

    act(() => {
      result.current.setSearchQuery('stale-term');
    });
    expect(result.current.searchQuery).toBe('stale-term');

    // External navigation resets initialSearch before 400ms elapses.
    rerender({ initialSearch: 'fresh' });
    expect(result.current.searchQuery).toBe('fresh');

    // Syncing back to '' should cancel any stale push for 'stale-term'.
    rerender({ initialSearch: '' });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(pushMock).not.toHaveBeenCalled();
  });
});
