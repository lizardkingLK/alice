import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { SidebarProvider } from '@repo/ui/components/ui/sidebar';
import { TooltipProvider } from '@repo/ui/components/ui/tooltip';
import { DashboardSidebar } from '@/app/dashboard/_components/dashboard-sidebar';
import { SidebarProjectSwitcher } from '@/app/dashboard/_components/sidebar-project-switcher';
import { GlobalProjectProvider } from '@/components/projects/global-project-provider';
import {
  readBoardDefaults,
  writeBoardDefaults,
} from '@/app/board/_helpers/board-defaults-storage';
import {
  GLOBAL_PROJECT_COOKIE_NAME,
  parseGlobalProjectCookie,
} from '@/lib/projects/global-project-cookie';
import { ENABLE_SIDEBAR_PROJECT_SWITCHER } from '@/lib/projects/global-project-navigation';
import type { ResolvedGlobalProjectState } from '@/lib/projects/resolve-global-project';

const pushMock = vi.fn();
const refreshMock = vi.fn();
let mockPathname = '/board/projects/ALPHA';
let mockSearch = 'tab=calendar&workflow=wf-1';

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
  useSearchParams: () => new URLSearchParams(mockSearch),
  useRouter: () => ({
    push: pushMock,
    refresh: refreshMock,
  }),
}));

vi.mock('@/app/board/_hooks/use-workspace-defaults-nav-preference', () => ({
  useWorkspaceDefaultsNavPreference: () => null,
}));

vi.mock('@/lib/favorites/use-favorites', () => ({
  useFavorites: () => ({
    favorites: [],
    toggle: vi.fn(),
    isFavorited: () => false,
    normalizePathname: (path: string) => path,
  }),
}));

const PROJECTS = [
  { id: 'proj-alpha', key: 'ALPHA', name: 'Alpha Core' },
  { id: 'proj-beta', key: 'BETA', name: 'Beta Mobile' },
] as const;

function makeState(
  overrides: Partial<ResolvedGlobalProjectState> = {}
): ResolvedGlobalProjectState {
  const activeProjectId =
    overrides.activeProjectId !== undefined
      ? overrides.activeProjectId
      : 'proj-alpha';
  const projects = overrides.projects ?? PROJECTS;
  return {
    activeProjectId,
    activeProjectKey: 'ALPHA',
    activeProject:
      overrides.activeProject !== undefined
        ? overrides.activeProject
        : (projects.find((project) => project.id === activeProjectId) ?? null),
    isActiveProjectArchived: false,
    savedProjectId: 'proj-alpha',
    savedProjectKey: 'ALPHA',
    projects,
    source: 'cookie',
    isRouteOverride: false,
    isExplicitRouteUnauthorized: false,
    shouldClearStaleCookie: false,
    ...overrides,
  };
}

function renderSwitcher(
  initialState: ResolvedGlobalProjectState,
  options?: { readonly defaultOpen?: boolean }
) {
  return render(
    <TooltipProvider>
      <GlobalProjectProvider userId="user-1" initialState={initialState}>
        <SidebarProvider defaultOpen={options?.defaultOpen ?? true}>
          <SidebarProjectSwitcher />
        </SidebarProvider>
      </GlobalProjectProvider>
    </TooltipProvider>
  );
}

describe('SidebarProjectSwitcher', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPathname = '/board/projects/ALPHA';
    mockSearch = 'tab=calendar&workflow=wf-1';
    document.cookie = `${GLOBAL_PROJECT_COOKIE_NAME}=; path=/; max-age=0`;
    window.localStorage.clear();
  });

  it('switches project, updates cookie, clears incompatible filters, and navigates canonically', () => {
    renderSwitcher(makeState());

    fireEvent.click(
      screen.getByRole('button', { name: /Project switcher: Alpha Core/i })
    );

    const searchInput = screen.getByLabelText('Search projects');
    fireEvent.change(searchInput, { target: { value: 'beta' } });
    const projects = within(screen.getByRole('group', { name: 'Projects' }));
    expect(projects.queryByRole('button', { name: /Alpha Core/i })).toBeNull();

    const betaProject = projects.getByRole('button', { name: /Beta Mobile/i });
    expect(betaProject).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(betaProject);

    expect(pushMock).toHaveBeenCalledWith('/projects/BETA/board?tab=calendar');
    const rawCookie = document.cookie
      .split('; ')
      .find((entry) => entry.startsWith(`${GLOBAL_PROJECT_COOKIE_NAME}=`))
      ?.split('=')[1];
    expect(parseGlobalProjectCookie(rawCookie)).toEqual({
      userId: 'user-1',
      projectId: 'proj-beta',
    });
  });

  it('explicitly selects All Projects, clears cookie and board-defaults, and navigates to ?project=all', () => {
    writeBoardDefaults('user-1', {
      projectId: 'proj-alpha',
      sprintId: 'sp-1',
      projectKey: 'ALPHA',
      sprintSlug: 'sprint-1',
    });

    renderSwitcher(makeState());

    fireEvent.click(
      screen.getByRole('button', { name: /Project switcher: Alpha Core/i })
    );
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Projects' })).getByRole(
        'button',
        { name: /All Projects/i }
      )
    );

    expect(pushMock).toHaveBeenCalledWith('/projects/all/board?tab=calendar');
    expect(document.cookie).not.toContain('proj-alpha');
    expect(readBoardDefaults('user-1')).toBeNull();
  });

  it('avoids duplicate navigation and unintended cookie writes when selecting already active project', () => {
    renderSwitcher(makeState());

    fireEvent.click(
      screen.getByRole('button', { name: /Project switcher: Alpha Core/i })
    );
    const activeProject = within(
      screen.getByRole('group', { name: 'Projects' })
    ).getByRole('button', { name: /Alpha Core/i });
    expect(activeProject).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(activeProject);

    expect(pushMock).not.toHaveBeenCalled();
    expect(refreshMock).not.toHaveBeenCalled();
    expect(document.cookie).not.toContain(`${GLOBAL_PROJECT_COOKIE_NAME}=`);
  });

  it('preserves deep-link URL precedence without rewriting cookie until explicit pick', () => {
    mockPathname = '/projects/BETA/board';
    mockSearch = '';

    renderSwitcher(
      makeState({
        activeProjectId: 'proj-beta',
        activeProjectKey: 'BETA',
        savedProjectId: 'proj-alpha',
        savedProjectKey: 'ALPHA',
        source: 'route',
        isRouteOverride: true,
      })
    );

    // Displays route project without writing cookie on mount.
    expect(
      screen.getByRole('button', { name: /Project switcher: Beta Mobile/i })
    ).toBeInTheDocument();
    expect(document.cookie).not.toContain('proj-beta');

    // Picking the same route-overridden project persists preference without duplicate navigation.
    fireEvent.click(
      screen.getByRole('button', { name: /Project switcher: Beta Mobile/i })
    );
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Projects' })).getByRole(
        'button',
        { name: /Beta Mobile/i }
      )
    );

    expect(pushMock).not.toHaveBeenCalled();
    expect(document.cookie).toContain('proj-beta');
  });

  it('handles unauthorized route state, empty project lists, search empty state, and collapsed mode', () => {
    renderSwitcher(
      makeState({
        activeProjectId: null,
        activeProjectKey: null,
        savedProjectId: 'proj-alpha',
        savedProjectKey: 'ALPHA',
        projects: [],
        source: 'route-unauthorized',
        isRouteOverride: true,
        isExplicitRouteUnauthorized: true,
      }),
      { defaultOpen: false }
    );

    const trigger = screen.getByRole('button', {
      name: /Project switcher: No access/i,
    });
    expect(trigger).toBeInTheDocument();

    fireEvent.click(trigger);
    expect(
      screen.getByText('No active projects available.')
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Search projects'), {
      target: { value: 'zzzz' },
    });
    expect(screen.getByText('No matching projects.')).toBeInTheDocument();
  });

  it('enables visible switcher and global nav hrefs in DashboardSidebar by default and supports opting out', () => {
    expect(ENABLE_SIDEBAR_PROJECT_SWITCHER).toBe(true);

    const { rerender } = render(
      <TooltipProvider>
        <GlobalProjectProvider userId="user-1" initialState={makeState()}>
          <SidebarProvider>
            <DashboardSidebar userId="user-1" role="member" />
          </SidebarProvider>
        </GlobalProjectProvider>
      </TooltipProvider>
    );

    expect(
      screen.getByRole('button', { name: /Project switcher: Alpha Core/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Board$/i })).toHaveAttribute(
      'href',
      '/projects/ALPHA/board'
    );
    expect(screen.getByRole('link', { name: /^Work Items$/i })).toHaveAttribute(
      'href',
      '/projects/ALPHA/work-items'
    );
    expect(screen.getByRole('link', { name: /^My Work$/i })).toHaveAttribute(
      'href',
      '/projects/ALPHA/member'
    );

    rerender(
      <TooltipProvider>
        <GlobalProjectProvider userId="user-1" initialState={makeState()}>
          <SidebarProvider>
            <DashboardSidebar
              userId="user-1"
              role="member"
              showProjectSwitcher={false}
            />
          </SidebarProvider>
        </GlobalProjectProvider>
      </TooltipProvider>
    );

    expect(
      screen.queryByRole('button', { name: /Project switcher/i })
    ).toBeNull();
    expect(screen.getByRole('link', { name: /^Board$/i })).toHaveAttribute(
      'href',
      '/board'
    );
  });
});
