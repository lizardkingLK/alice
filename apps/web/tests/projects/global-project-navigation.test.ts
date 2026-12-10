import { describe, expect, it } from 'vitest';
import {
  resolveGlobalSidebarNavHref,
  resolveProjectSwitchNavigation,
  sanitizeProjectSwitchSearchParams,
} from '@/lib/projects/global-project-navigation';

const ALPHA = { id: 'proj-alpha', key: 'ALPHA' } as const;
const BETA = { id: 'proj-beta', key: 'BETA' } as const;

describe('sanitizeProjectSwitchSearchParams', () => {
  it('clears project-specific filters and page while preserving compatible params', () => {
    const sanitized = sanitizeProjectSwitchSearchParams(
      'project=proj-1&sprint=sp-1&assignee=u-1&workflow=wf-1&labels=bug&type=story&status=todo&parent=wi-1&page=3&tab=calendar&view=tree&search=auth&limit=50'
    );

    expect(sanitized.toString()).toBe(
      'tab=calendar&view=tree&search=auth&limit=50'
    );
  });
});

describe('resolveProjectSwitchNavigation', () => {
  it('navigates board, backlog, work-items, member, and sprints to project-rooted paths and clears incompatible filters', () => {
    expect(
      resolveProjectSwitchNavigation({
        pathname: '/board/projects/ALPHA/sprints/sprint-1',
        searchParams: 'tab=calendar&workflow=wf-1&labels=ui&page=2',
        target: BETA,
      })
    ).toEqual({
      action: 'navigate',
      href: '/projects/BETA/board?tab=calendar',
    });

    expect(
      resolveProjectSwitchNavigation({
        pathname: '/backlog/projects/ALPHA',
        searchParams: 'assignee=u-1&search=login',
        target: BETA,
      })
    ).toEqual({
      action: 'navigate',
      href: '/projects/BETA/backlog?search=login',
    });

    expect(
      resolveProjectSwitchNavigation({
        pathname: '/work-items/projects/ALPHA/sprints/sprint-2',
        searchParams: 'view=tree&type=bug&labels=p0&page=4',
        target: BETA,
      })
    ).toEqual({
      action: 'navigate',
      href: '/projects/BETA/work-items?view=tree',
    });

    expect(
      resolveProjectSwitchNavigation({
        pathname: '/member/projects/ALPHA',
        searchParams: 'search=api&sprint=sp-1',
        target: BETA,
      })
    ).toEqual({
      action: 'navigate',
      href: '/projects/BETA/member?search=api',
    });

    expect(
      resolveProjectSwitchNavigation({
        pathname: '/projects/ALPHA/sprints',
        searchParams: 'tab=archived&page=2',
        target: BETA,
      })
    ).toEqual({
      action: 'navigate',
      href: '/projects/BETA/sprints?tab=archived',
    });
  });

  it('uses /projects/all/<area> when switching workspace routes to All Projects', () => {
    expect(
      resolveProjectSwitchNavigation({
        pathname: '/projects/ALPHA/board',
        searchParams: 'tab=calendar&workflow=wf-1',
        target: null,
      })
    ).toEqual({
      action: 'navigate',
      href: '/projects/all/board?tab=calendar',
    });

    expect(
      resolveProjectSwitchNavigation({
        pathname: '/projects/ALPHA/work-items',
        searchParams: 'view=list',
        target: null,
      })
    ).toEqual({
      action: 'navigate',
      href: '/projects/all/work-items?view=list',
    });

    expect(
      resolveProjectSwitchNavigation({
        pathname: '/projects/ALPHA/backlog',
        target: null,
      })
    ).toEqual({
      action: 'navigate',
      href: '/projects/all/backlog',
    });

    expect(
      resolveProjectSwitchNavigation({
        pathname: '/projects/ALPHA/member',
        target: null,
      })
    ).toEqual({
      action: 'navigate',
      href: '/projects/all/member',
    });
  });

  it('clears path resource IDs for detail and report routes', () => {
    expect(
      resolveProjectSwitchNavigation({
        pathname: '/work-items/wi-123',
        target: BETA,
      })
    ).toEqual({
      action: 'navigate',
      href: '/projects/BETA/work-items',
    });

    expect(
      resolveProjectSwitchNavigation({
        pathname: '/sprints/sp-123/report',
        target: BETA,
      })
    ).toEqual({
      action: 'navigate',
      href: '/projects/BETA/sprints',
    });

    expect(
      resolveProjectSwitchNavigation({
        pathname: '/sprints',
        searchParams: 'project=proj-alpha&tab=archived&page=2',
        target: null,
      })
    ).toEqual({
      action: 'navigate',
      href: '/projects/all/sprints?tab=archived',
    });
  });

  it('handles /projects/[id]/* workspace and details tab routes safely for project switches and All Projects', () => {
    expect(
      resolveProjectSwitchNavigation({
        pathname: '/projects/ALPHA/details/work-items',
        searchParams: 'assignee=u-1&search=bug',
        target: BETA,
      })
    ).toEqual({
      action: 'navigate',
      href: '/projects/BETA/details/work-items?search=bug',
    });

    expect(
      resolveProjectSwitchNavigation({
        pathname: '/projects/ALPHA/details/members',
        target: null,
      })
    ).toEqual({
      action: 'navigate',
      href: '/projects',
    });

    expect(
      resolveProjectSwitchNavigation({
        pathname: '/projects/ALPHA',
        target: null,
      })
    ).toEqual({
      action: 'navigate',
      href: '/projects',
    });

    expect(
      resolveProjectSwitchNavigation({
        pathname: '/projects/ALPHA/board',
        searchParams: 'sprint=sp-1&tab=calendar',
        target: BETA,
      })
    ).toEqual({
      action: 'navigate',
      href: '/projects/BETA/board?tab=calendar',
    });

    expect(
      resolveProjectSwitchNavigation({
        pathname: '/projects/ALPHA/board',
        target: null,
      })
    ).toEqual({
      action: 'navigate',
      href: '/projects/all/board',
    });

    expect(
      resolveProjectSwitchNavigation({
        pathname: '/projects/ALPHA/sprints/sprint-1/work-items/wi-9',
        target: BETA,
      })
    ).toEqual({
      action: 'navigate',
      href: '/projects/BETA/work-items',
    });

    expect(
      resolveProjectSwitchNavigation({
        pathname: '/projects/ALPHA/sprints/sprint-1/summary-report',
        target: BETA,
      })
    ).toEqual({
      action: 'navigate',
      href: '/projects/BETA/sprints',
    });

    expect(
      resolveProjectSwitchNavigation({
        pathname: '/projects/ALPHA/sprints/sprint-1/summary-report',
        target: null,
      })
    ).toEqual({
      action: 'navigate',
      href: '/projects/all/sprints',
    });
  });

  it('avoids duplicate navigation when target URL matches current URL', () => {
    expect(
      resolveProjectSwitchNavigation({
        pathname: '/projects/ALPHA/board',
        searchParams: 'tab=calendar',
        target: ALPHA,
      })
    ).toEqual({ action: 'none' });

    expect(
      resolveProjectSwitchNavigation({
        pathname: '/projects/all/work-items',
        searchParams: 'view=list',
        target: null,
      })
    ).toEqual({ action: 'none' });
  });

  it('refreshes project-aware non-path routes and no-ops on project-agnostic routes', () => {
    expect(
      resolveProjectSwitchNavigation({ pathname: '/dashboard', target: BETA })
    ).toEqual({ action: 'refresh' });
    expect(
      resolveProjectSwitchNavigation({ pathname: '/reports', target: BETA })
    ).toEqual({ action: 'refresh' });
    expect(
      resolveProjectSwitchNavigation({ pathname: '/charts/c-1', target: BETA })
    ).toEqual({ action: 'refresh' });
    expect(
      resolveProjectSwitchNavigation({ pathname: '/settings', target: BETA })
    ).toEqual({ action: 'none' });
    expect(
      resolveProjectSwitchNavigation({ pathname: '/notes', target: null })
    ).toEqual({ action: 'none' });
  });
});

describe('resolveGlobalSidebarNavHref', () => {
  it('routes directly to /projects/{KEY|all}/{area} on authorized routes', () => {
    const activeSelection = {
      activeProjectId: 'proj-alpha',
      activeProjectKey: 'ALPHA',
      savedProjectId: 'proj-beta',
      savedProjectKey: 'BETA',
      isExplicitRouteUnauthorized: false,
    };

    expect(resolveGlobalSidebarNavHref('/board', activeSelection)).toBe(
      '/projects/ALPHA/board'
    );
    expect(resolveGlobalSidebarNavHref('/backlog', activeSelection)).toBe(
      '/projects/ALPHA/backlog'
    );
    expect(resolveGlobalSidebarNavHref('/work-items', activeSelection)).toBe(
      '/projects/ALPHA/work-items'
    );
    expect(resolveGlobalSidebarNavHref('/member', activeSelection)).toBe(
      '/projects/ALPHA/member'
    );
    expect(resolveGlobalSidebarNavHref('/sprints', activeSelection)).toBe(
      '/projects/ALPHA/sprints'
    );
    expect(resolveGlobalSidebarNavHref('/dashboard', activeSelection)).toBe(
      '/dashboard'
    );

    const allSelection = {
      activeProjectId: null,
      activeProjectKey: null,
      savedProjectId: null,
      savedProjectKey: null,
      isExplicitRouteUnauthorized: false,
    };
    expect(resolveGlobalSidebarNavHref('/board', allSelection)).toBe(
      '/projects/all/board'
    );
    expect(resolveGlobalSidebarNavHref('/sprints', allSelection)).toBe(
      '/projects/all/sprints'
    );
  });

  it('falls back to validated saved preference when current route is unauthorized', () => {
    const unauthorizedSelection = {
      activeProjectId: null,
      activeProjectKey: null,
      savedProjectId: 'proj-beta',
      savedProjectKey: 'BETA',
      isExplicitRouteUnauthorized: true,
    };

    expect(resolveGlobalSidebarNavHref('/board', unauthorizedSelection)).toBe(
      '/projects/BETA/board'
    );
    expect(resolveGlobalSidebarNavHref('/sprints', unauthorizedSelection)).toBe(
      '/projects/BETA/sprints'
    );
  });
});
