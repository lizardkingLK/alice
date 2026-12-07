import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, renderHook, screen } from '@testing-library/react';
import { writeBoardDefaults } from '@/app/board/_helpers/board-defaults-storage';
import { GlobalProjectProvider } from '@/components/projects/global-project-provider';
import { useChartsWorkspaceDefaults } from '@/app/charts/_hooks/use-charts-workspace-defaults';
import { ChartsWorkspaceFilterDialog } from '@/app/charts/_components/charts-workspace-filter-dialog';
import { ReportsWorkspace } from '@/app/reports/_components/reports-workspace';
import type { Project } from '@/app/projects/_services/projects.mutations.shared';
import type { ResolvedGlobalProjectState } from '@/lib/projects/resolve-global-project';

const getWorkItemsPaginatedMock = vi.fn();
const getSprintsPaginatedServerMock = vi.fn();
const getSprintBurndownServerMock = vi.fn();
const replaceMock = vi.fn();
let mockSearchParams = new URLSearchParams();

const eqCalls: Array<[string, unknown]> = [];
const inCalls: Array<[string, unknown]> = [];

function createMockSupabaseQuery(result: { data?: unknown[]; count?: number }) {
  const builder = {
    select: () => builder,
    eq: (col: string, val: unknown) => {
      eqCalls.push([col, val]);
      return builder;
    },
    neq: () => builder,
    in: (col: string, val: unknown) => {
      inCalls.push([col, val]);
      return builder;
    },
    order: () => builder,
    limit: () => Promise.resolve({ data: result.data ?? [], error: null }),
    then: (
      // eslint-disable-next-line no-unused-vars -- promise thenable mock
      resolve: (value: { count: number; error: null }) => unknown
    ) => Promise.resolve(resolve({ count: result.count ?? 0, error: null })),
  };
  return builder;
}

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock, push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/reports',
  useSearchParams: () => mockSearchParams,
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    from: () => createMockSupabaseQuery({ data: [], count: 3 }),
  })),
}));

vi.mock('@/app/work-items/_services/work-items.reads.server', () => ({
  getWorkItemsPaginated: (...args: unknown[]) =>
    getWorkItemsPaginatedMock(...args),
}));

vi.mock('@/app/sprints/_services/sprints.reads.server', () => ({
  getSprintsPaginatedServer: (...args: unknown[]) =>
    getSprintsPaginatedServerMock(...args),
}));

vi.mock('@/app/sprints/_services/sprints.reads.burndown.server', () => ({
  getSprintBurndownServer: (...args: unknown[]) =>
    getSprintBurndownServerMock(...args),
}));

import { getMyWorkOverviewStats } from '@/app/dashboard/_services/dashboard.reads.productivity.server';
import {
  getAssignedCompletion,
  listAssignedWipItems,
} from '@/app/dashboard/_services/my-work-snapshot.reads.server';
import { getDashboardBurndownBootstrap } from '@/app/dashboard/_services/dashboard.reads.burndown.server';

const PROJECTS: Project[] = [
  {
    id: 'proj-alpha',
    key: 'ALPHA',
    name: 'Alpha',
    status: 'active',
  } as Project,
  { id: 'proj-beta', key: 'BETA', name: 'Beta', status: 'active' } as Project,
];

const REPORT_PROJECTS = [
  { id: 'proj-alpha', key: 'ALPHA', name: 'Alpha' },
  { id: 'proj-beta', key: 'BETA', name: 'Beta' },
];

const REPORT_SPRINTS = [
  { id: 'sp-alpha', name: 'Alpha Sprint', projectId: 'proj-alpha' },
  { id: 'sp-beta', name: 'Beta Sprint', projectId: 'proj-beta' },
];

function makeGlobalState(
  overrides: Partial<ResolvedGlobalProjectState> = {}
): ResolvedGlobalProjectState {
  return {
    activeProjectId: 'proj-alpha',
    activeProjectKey: 'ALPHA',
    activeProject: { id: 'proj-alpha', key: 'ALPHA', name: 'Alpha' },
    isActiveProjectArchived: false,
    savedProjectId: 'proj-alpha',
    savedProjectKey: 'ALPHA',
    projects: [
      { id: 'proj-alpha', key: 'ALPHA', name: 'Alpha' },
      { id: 'proj-beta', key: 'BETA', name: 'Beta' },
    ],
    source: 'cookie',
    isRouteOverride: false,
    isExplicitRouteUnauthorized: false,
    shouldClearStaleCookie: false,
    ...overrides,
  };
}

describe('Phase 5 Dashboard server query scoping', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    eqCalls.length = 0;
    inCalls.length = 0;
    getWorkItemsPaginatedMock.mockResolvedValue({
      workItems: [],
      totalCount: 4,
      page: 1,
      limit: 1,
      totalPages: 4,
    });
    getSprintsPaginatedServerMock.mockResolvedValue({
      sprints: [],
      pagination: { page: 1, limit: 50, totalCount: 0, totalPages: 1 },
    });
  });

  it('scopes getMyWorkOverviewStats to concrete projectId, All Projects projectIds, or empty list', async () => {
    await getMyWorkOverviewStats('user-1', { projectId: 'proj-alpha' });
    expect(getWorkItemsPaginatedMock).toHaveBeenCalledWith(
      1,
      1,
      undefined,
      expect.objectContaining({ assigneeId: 'user-1', projectId: 'proj-alpha' })
    );

    getWorkItemsPaginatedMock.mockClear();
    await getMyWorkOverviewStats('user-1', {
      projectId: null,
      projectIds: ['proj-alpha', 'proj-beta'],
    });
    expect(getWorkItemsPaginatedMock).toHaveBeenCalledWith(
      1,
      1,
      undefined,
      expect.objectContaining({ projectIds: ['proj-alpha', 'proj-beta'] })
    );

    getWorkItemsPaginatedMock.mockClear();
    const empty = await getMyWorkOverviewStats('user-1', {
      projectId: null,
      projectIds: [],
    });
    expect(empty).toEqual({
      assignedOpen: 0,
      pendingStories: 0,
      inProgress: 0,
    });
    expect(getWorkItemsPaginatedMock).not.toHaveBeenCalled();
  });

  it('enforces project_id filter in listAssignedWipItems and getAssignedCompletion', async () => {
    await listAssignedWipItems('user-1', 5, { projectId: 'proj-alpha' });
    expect(eqCalls).toContainEqual(['project_id', 'proj-alpha']);

    eqCalls.length = 0;
    inCalls.length = 0;
    await getAssignedCompletion('user-1', {
      projectId: null,
      projectIds: ['proj-alpha', 'proj-beta'],
    });
    expect(inCalls).toContainEqual(['project_id', ['proj-alpha', 'proj-beta']]);

    const emptyCompletion = await getAssignedCompletion('user-1', {
      projectId: null,
      projectIds: [],
    });
    expect(emptyCompletion).toEqual({
      doneCount: 0,
      totalCount: 0,
      percent: 0,
    });
  });

  it('scopes getDashboardBurndownBootstrap sprints to effective project or all authorized projects', async () => {
    await getDashboardBurndownBootstrap({ projectId: 'proj-alpha' });
    expect(getSprintsPaginatedServerMock).toHaveBeenCalledWith(
      'active',
      1,
      50,
      undefined,
      { projectId: 'proj-alpha' }
    );

    getSprintsPaginatedServerMock.mockClear();
    await getDashboardBurndownBootstrap({
      projectId: null,
      projectIds: ['proj-alpha', 'proj-beta'],
    });
    expect(getSprintsPaginatedServerMock).toHaveBeenCalledWith(
      'active',
      1,
      50,
      undefined,
      { projectIds: ['proj-alpha', 'proj-beta'] }
    );

    getSprintsPaginatedServerMock.mockClear();
    const empty = await getDashboardBurndownBootstrap({
      projectId: null,
      projectIds: [],
    });
    expect(empty).toEqual({
      sprints: [],
      defaultSprintId: null,
      burndown: null,
    });
    expect(getSprintsPaginatedServerMock).not.toHaveBeenCalled();
  });
});

describe('Phase 5 Reports global default & explicit multi-project override', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSearchParams = new URLSearchParams('timezone=UTC&date=2026-01-15');
  });

  it('follows global defaultProjectId when URL has no projects param and updates on refresh', () => {
    const { rerender } = render(
      <ReportsWorkspace
        projects={REPORT_PROJECTS}
        sprints={REPORT_SPRINTS}
        defaultProjectId="proj-alpha"
      />
    );

    expect(screen.getByLabelText('Alpha (ALPHA)')).toBeChecked();
    expect(screen.getByLabelText('Beta (BETA)')).not.toBeChecked();
    expect(screen.getByLabelText('Alpha Sprint')).toBeInTheDocument();
    expect(screen.queryByLabelText('Beta Sprint')).toBeNull();

    // Switching global project to Beta revalidates visible sprints.
    rerender(
      <ReportsWorkspace
        projects={REPORT_PROJECTS}
        sprints={REPORT_SPRINTS}
        defaultProjectId="proj-beta"
      />
    );
    expect(screen.getByLabelText('Alpha (ALPHA)')).not.toBeChecked();
    expect(screen.getByLabelText('Beta (BETA)')).toBeChecked();
    expect(screen.getByLabelText('Beta Sprint')).toBeInTheDocument();
    expect(screen.queryByLabelText('Alpha Sprint')).toBeNull();

    // Switching to All Projects clears single-project seed.
    rerender(
      <ReportsWorkspace
        projects={REPORT_PROJECTS}
        sprints={REPORT_SPRINTS}
        defaultProjectId={null}
      />
    );
    expect(screen.getByLabelText('Alpha (ALPHA)')).not.toBeChecked();
    expect(screen.getByLabelText('Beta (BETA)')).not.toBeChecked();
    expect(screen.getByLabelText('Alpha Sprint')).toBeInTheDocument();
    expect(screen.getByLabelText('Beta Sprint')).toBeInTheDocument();
  });

  it('preserves explicit multi-project URL overrides even when defaultProjectId changes', () => {
    mockSearchParams = new URLSearchParams(
      'timezone=UTC&date=2026-01-15&projects=proj-alpha,proj-beta'
    );

    const { rerender } = render(
      <ReportsWorkspace
        projects={REPORT_PROJECTS}
        sprints={REPORT_SPRINTS}
        defaultProjectId="proj-alpha"
      />
    );

    expect(screen.getByLabelText('Alpha (ALPHA)')).toBeChecked();
    expect(screen.getByLabelText('Beta (BETA)')).toBeChecked();

    rerender(
      <ReportsWorkspace
        projects={REPORT_PROJECTS}
        sprints={REPORT_SPRINTS}
        defaultProjectId="proj-beta"
      />
    );
    expect(screen.getByLabelText('Alpha (ALPHA)')).toBeChecked();
    expect(screen.getByLabelText('Beta (BETA)')).toBeChecked();
  });
});

describe('Phase 5 Charts global defaults', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('derives new-widget defaults from GlobalProjectProvider rather than legacy board-defaults', () => {
    writeBoardDefaults('user-1', {
      projectId: 'proj-beta',
      sprintId: null,
      projectKey: 'BETA',
    });

    const wrapper = ({ children }: { children: ReactNode }) => (
      <GlobalProjectProvider
        userId="user-1"
        initialState={makeGlobalState({
          activeProjectId: 'proj-alpha',
          activeProjectKey: 'ALPHA',
        })}
      >
        {children}
      </GlobalProjectProvider>
    );

    const { result } = renderHook(
      () =>
        useChartsWorkspaceDefaults({
          userId: 'user-1',
          projects: PROJECTS,
          sprints: [],
        }),
      { wrapper }
    );

    expect(result.current.savedPreference).toEqual({
      projectId: 'proj-alpha',
      sprintId: null,
      projectKey: 'ALPHA',
    });

    const allWrapper = ({ children }: { children: ReactNode }) => (
      <GlobalProjectProvider
        userId="user-1"
        initialState={makeGlobalState({
          activeProjectId: null,
          activeProjectKey: null,
          source: 'default-all',
        })}
      >
        {children}
      </GlobalProjectProvider>
    );

    const allResult = renderHook(
      () =>
        useChartsWorkspaceDefaults({
          userId: 'user-1',
          projects: PROJECTS,
          sprints: [],
        }),
      { wrapper: allWrapper }
    );
    expect(allResult.result.current.savedPreference).toBeNull();
  });

  it('ChartsWorkspaceFilterDialog hides obsolete Set as default control', () => {
    render(
      <ChartsWorkspaceFilterDialog
        projects={PROJECTS}
        sprints={[]}
        activeFilter={{ projectId: 'proj-alpha', sprintId: null }}
        onApplyFilter={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /filter/i }));
    expect(screen.queryByText(/Set as default/i)).toBeNull();
  });
});
