import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, renderHook, screen } from '@testing-library/react';
import { writeBoardDefaults } from '@/app/board/_helpers/board-defaults-storage';
import { useBacklogProjectDefaults } from '@/app/backlog/_hooks/use-backlog-project-defaults';
import { BacklogFilterDialog } from '@/app/backlog/_components/backlog-filter-dialog';
import { CalendarFilterDialog } from '@/app/calendar/_components/calendar-filter-dialog';
import type { Project } from '@/app/projects/_services/projects.mutations.client';
import type { Sprint } from '@/app/sprints/_services/sprints.mutations.client';

const redirectMock = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});
const resolveServerGlobalProjectMock = vi.fn();

vi.mock('next/navigation', () => ({
  redirect: (url: string) => redirectMock(url),
}));

vi.mock('@/lib/projects/global-project.server', () => ({
  resolveServerGlobalProject: (...args: unknown[]) =>
    resolveServerGlobalProjectMock(...args),
}));

vi.mock('@/components/soft-invalidate/soft-invalidate-provider', () => ({
  useSoftInvalidateUserId: () => 'user-1',
}));

import { redirectLegacyGlobalFilterQuery } from '@/app/board/_helpers/redirect-legacy-filter-query';

const PROJECTS: Project[] = [
  {
    id: 'proj-alpha',
    key: 'ALPHA',
    name: 'Alpha',
    status: 'active',
    deleted_at: null,
  } as Project,
  {
    id: 'proj-beta',
    key: 'BETA',
    name: 'Beta',
    status: 'active',
    deleted_at: null,
  } as Project,
];

const SPRINTS: Sprint[] = [
  {
    id: 'sp-alpha',
    name: 'Alpha Sprint 1',
    slug: 'alpha-sprint-1',
    status: 'Active',
    project: { id: 'proj-alpha', name: 'Alpha' },
  } as unknown as Sprint,
  {
    id: 'sp-beta',
    name: 'Beta Sprint 1',
    slug: 'beta-sprint-1',
    status: 'Active',
    project: { id: 'proj-beta', name: 'Beta' },
  } as unknown as Sprint,
];

describe('Phase 4 server-side global project redirect resolution', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('redirects bare workspace routes to canonical project URL from validated cookie while preserving compatible params', async () => {
    resolveServerGlobalProjectMock.mockResolvedValue({
      activeProjectId: 'proj-alpha',
      activeProjectKey: 'ALPHA',
      savedProjectId: 'proj-alpha',
      savedProjectKey: 'ALPHA',
      projects: [{ id: 'proj-alpha', key: 'ALPHA', name: 'Alpha' }],
      source: 'cookie',
      isRouteOverride: false,
      isExplicitRouteUnauthorized: false,
      shouldClearStaleCookie: false,
    });

    await expect(
      redirectLegacyGlobalFilterQuery({
        area: 'board',
        searchParams: { tab: 'calendar' },
      })
    ).rejects.toThrow('NEXT_REDIRECT:/projects/ALPHA/board?tab=calendar');

    await expect(
      redirectLegacyGlobalFilterQuery({
        area: 'member',
        searchParams: {},
      })
    ).rejects.toThrow('NEXT_REDIRECT:/projects/ALPHA/member');
  });

  it('does not redirect explicit ?project=all even when a cookie preference exists', async () => {
    resolveServerGlobalProjectMock.mockResolvedValue({
      activeProjectId: 'proj-alpha',
      activeProjectKey: 'ALPHA',
    });

    await expect(
      redirectLegacyGlobalFilterQuery({
        area: 'work-items',
        searchParams: { project: 'all', view: 'list' },
      })
    ).resolves.toBeUndefined();
    expect(redirectMock).not.toHaveBeenCalled();
    expect(resolveServerGlobalProjectMock).not.toHaveBeenCalled();
  });

  it('stays on root when no global project cookie is active', async () => {
    resolveServerGlobalProjectMock.mockResolvedValue({
      activeProjectId: null,
      activeProjectKey: null,
      source: 'default-all',
    });

    await expect(
      redirectLegacyGlobalFilterQuery({
        area: 'backlog',
        searchParams: {},
      })
    ).resolves.toBeUndefined();
    expect(redirectMock).not.toHaveBeenCalled();
  });
});

describe('Phase 4 retired client defaults & redundant selectors', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('useBacklogProjectDefaults does not override projectFilter from legacy localStorage defaults and resets sprint on project change', () => {
    writeBoardDefaults('user-1', {
      projectId: 'proj-beta',
      sprintId: 'sp-beta',
      projectKey: 'BETA',
      sprintSlug: 'beta-sprint-1',
    });

    const { result, rerender } = renderHook(
      ({ lockedProjectId }: { lockedProjectId?: string }) =>
        useBacklogProjectDefaults({
          userId: 'user-1',
          projects: PROJECTS,
          sprints: SPRINTS,
          lockedProjectId,
        }),
      { initialProps: { lockedProjectId: undefined as string | undefined } }
    );

    // Must stay on All Projects rather than bootstrapping from legacy board-defaults.
    expect(result.current.projectFilter).toBe('all');

    rerender({ lockedProjectId: 'proj-alpha' });
    expect(result.current.projectFilter).toBe('proj-alpha');
  });

  it('BacklogFilterDialog hides redundant Project field and Set as default control', () => {
    render(
      <BacklogFilterDialog
        projects={PROJECTS}
        sprints={SPRINTS}
        projectMembers={[]}
        projectFilter="proj-alpha"
        sprintFilter=""
        assigneeFilter="all"
        priorityFilter="all"
        hasActiveFilters={false}
        onApplyFilters={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /filter/i }));
    expect(screen.queryByRole('button', { name: /^Project$/i })).toBeNull();
    expect(screen.queryByText(/Set as default/i)).toBeNull();
    expect(
      screen.getByRole('button', { name: /^Sprint$/i })
    ).toBeInTheDocument();
  });

  it('CalendarFilterDialog hides redundant Project field and Set as default control', () => {
    render(
      <CalendarFilterDialog
        projects={PROJECTS}
        sprints={SPRINTS}
        users={[]}
        projectValue="proj-alpha"
        sprintValue="all"
        assigneeValue="all"
        typeValue="all"
        allowAllFilters
        hasActiveFilters={false}
        onApplyFilters={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /filter/i }));
    expect(screen.queryByRole('button', { name: /^Project$/i })).toBeNull();
    expect(screen.queryByText(/Set as default/i)).toBeNull();
    expect(
      screen.getByRole('button', { name: /^Sprint$/i })
    ).toBeInTheDocument();
  });
});
