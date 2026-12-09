import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Project } from '@/app/projects/_services/projects.mutations.shared';
import {
  GLOBAL_PROJECT_COOKIE_NAME,
  encodeGlobalProjectCookie,
} from '@/lib/projects/global-project-cookie';
import {
  parseExplicitProjectScope,
  resolveGlobalProjectSelection,
} from '@/lib/projects/resolve-global-project';

const cookieGetMock = vi.fn();
const getDbUserMock = vi.fn();
const getAccessibleProjectListMock = vi.fn();

vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({
    get: cookieGetMock,
  })),
}));

vi.mock('@/lib/auth', () => ({
  getDbUser: () => getDbUserMock(),
}));

vi.mock('@/lib/projects/accessible-project-list', () => ({
  getAccessibleProjectList: (...args: unknown[]) =>
    getAccessibleProjectListMock(...args),
}));

import { resolveServerGlobalProject } from '@/lib/projects/global-project.server';

const ACTIVE_PROJECTS = [
  { id: 'proj-1', key: 'ALPHA', name: 'Alpha' },
  { id: 'proj-2', key: 'BETA', name: 'Beta' },
] as const;

describe('resolveGlobalProjectSelection', () => {
  it('follows precedence: authorized route > explicit All > validated cookie > All Projects', () => {
    const cookie = encodeGlobalProjectCookie({
      userId: 'user-1',
      projectId: 'proj-1',
    });

    // 1. Authorized explicit route overrides cookie without rewriting saved preference.
    const routeResult = resolveGlobalProjectSelection({
      userId: 'user-1',
      accessibleActiveProjects: ACTIVE_PROJECTS,
      rawCookie: cookie,
      routeScope: { kind: 'project', projectKey: 'beta' },
    });
    expect(routeResult.activeProjectId).toBe('proj-2');
    expect(routeResult.activeProjectKey).toBe('BETA');
    expect(routeResult.savedProjectId).toBe('proj-1');
    expect(routeResult.savedProjectKey).toBe('ALPHA');
    expect(routeResult.source).toBe('route');
    expect(routeResult.isRouteOverride).toBe(true);
    expect(routeResult.isExplicitRouteUnauthorized).toBe(false);

    // 2. Explicit All Projects overrides cookie without rewriting saved preference.
    const explicitAllResult = resolveGlobalProjectSelection({
      userId: 'user-1',
      accessibleActiveProjects: ACTIVE_PROJECTS,
      rawCookie: cookie,
      routeScope: { kind: 'all' },
    });
    expect(explicitAllResult.activeProjectId).toBeNull();
    expect(explicitAllResult.activeProjectKey).toBeNull();
    expect(explicitAllResult.savedProjectId).toBe('proj-1');
    expect(explicitAllResult.source).toBe('explicit-all');
    expect(explicitAllResult.isRouteOverride).toBe(true);
    expect(explicitAllResult.isExplicitRouteUnauthorized).toBe(false);

    // 3. Validated cookie applies when no explicit route scope is present.
    const cookieResult = resolveGlobalProjectSelection({
      userId: 'user-1',
      accessibleActiveProjects: ACTIVE_PROJECTS,
      rawCookie: cookie,
    });
    expect(cookieResult.activeProjectId).toBe('proj-1');
    expect(cookieResult.activeProjectKey).toBe('ALPHA');
    expect(cookieResult.source).toBe('cookie');
    expect(cookieResult.isRouteOverride).toBe(false);
    expect(cookieResult.shouldClearStaleCookie).toBe(false);

    // 4. Missing cookie defaults to All Projects.
    const defaultResult = resolveGlobalProjectSelection({
      userId: 'user-1',
      accessibleActiveProjects: ACTIVE_PROJECTS,
      rawCookie: null,
    });
    expect(defaultResult.activeProjectId).toBeNull();
    expect(defaultResult.source).toBe('default-all');
    expect(defaultResult.shouldClearStaleCookie).toBe(false);
  });

  it('does NOT silently fall back to cookie or another project when explicit route is unauthorized or invalid', () => {
    const cookie = encodeGlobalProjectCookie({
      userId: 'user-1',
      projectId: 'proj-1',
    });

    const result = resolveGlobalProjectSelection({
      userId: 'user-1',
      accessibleActiveProjects: ACTIVE_PROJECTS,
      rawCookie: cookie,
      routeScope: { kind: 'project', projectId: 'proj-revoked' },
    });

    expect(result.activeProjectId).toBeNull();
    expect(result.activeProjectKey).toBeNull();
    expect(result.savedProjectId).toBe('proj-1');
    expect(result.source).toBe('route-unauthorized');
    expect(result.isRouteOverride).toBe(true);
    expect(result.isExplicitRouteUnauthorized).toBe(true);
  });

  it('flags invalid cookies, user mismatches, inaccessible projects, and empty project lists for cleanup', () => {
    const malformed = resolveGlobalProjectSelection({
      userId: 'user-1',
      accessibleActiveProjects: ACTIVE_PROJECTS,
      rawCookie: 'not-valid-json',
    });
    expect(malformed.activeProjectId).toBeNull();
    expect(malformed.source).toBe('default-all');
    expect(malformed.shouldClearStaleCookie).toBe(true);

    const wrongUser = resolveGlobalProjectSelection({
      userId: 'user-1',
      accessibleActiveProjects: ACTIVE_PROJECTS,
      rawCookie: encodeGlobalProjectCookie({
        userId: 'user-2',
        projectId: 'proj-1',
      }),
    });
    expect(wrongUser.activeProjectId).toBeNull();
    expect(wrongUser.shouldClearStaleCookie).toBe(true);

    const emptyList = resolveGlobalProjectSelection({
      userId: 'user-1',
      accessibleActiveProjects: [],
      rawCookie: encodeGlobalProjectCookie({
        userId: 'user-1',
        projectId: 'proj-1',
      }),
    });
    expect(emptyList.activeProjectId).toBeNull();
    expect(emptyList.projects).toEqual([]);
    expect(emptyList.shouldClearStaleCookie).toBe(true);
  });

  it('resolves project keys from current authorized data rather than trusting stored keys', () => {
    const cookieWithStaleKey = encodeURIComponent(
      JSON.stringify({
        userId: 'user-1',
        projectId: 'proj-1',
        projectKey: 'OLD_KEY',
      })
    );

    const result = resolveGlobalProjectSelection({
      userId: 'user-1',
      accessibleActiveProjects: [
        { id: 'proj-1', key: 'RENAMED', name: 'Alpha' },
      ],
      rawCookie: cookieWithStaleKey,
    });

    expect(result.activeProjectKey).toBe('RENAMED');
    expect(result.savedProjectKey).toBe('RENAMED');
  });

  it('parses explicit route scopes including "all" sentinel', () => {
    expect(parseExplicitProjectScope()).toEqual({ kind: 'none' });
    expect(parseExplicitProjectScope({ explicitAll: true })).toEqual({
      kind: 'all',
    });
    expect(parseExplicitProjectScope({ projectId: 'all' })).toEqual({
      kind: 'all',
    });
    expect(parseExplicitProjectScope({ projectKey: 'ALL' })).toEqual({
      kind: 'all',
    });
    expect(parseExplicitProjectScope({ projectId: 'proj-1' })).toEqual({
      kind: 'project',
      projectId: 'proj-1',
    });
  });
});

describe('resolveServerGlobalProject', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function makeProject(overrides: Partial<Project>): Project {
    return {
      id: 'proj-1',
      key: 'ALPHA',
      name: 'Alpha',
      description: null,
      status: 'active',
      deleted_at: null,
      owner_id: 'user-1',
      created_at: new Date(),
      updated_at: new Date(),
      ...overrides,
    } as Project;
  }

  it('excludes archived and deleted projects from accessible active resolution', async () => {
    cookieGetMock.mockImplementation((name: string) =>
      name === GLOBAL_PROJECT_COOKIE_NAME
        ? {
            value: encodeGlobalProjectCookie({
              userId: 'user-1',
              projectId: 'proj-archived',
            }),
          }
        : undefined
    );
    getAccessibleProjectListMock.mockResolvedValue([
      makeProject({ id: 'proj-1', key: 'ALPHA', name: 'Alpha' }),
      makeProject({
        id: 'proj-archived',
        key: 'ARC',
        name: 'Archived',
        status: 'archived',
      }),
      makeProject({
        id: 'proj-deleted',
        key: 'DEL',
        name: 'Deleted',
        deleted_at: '2026-01-01T00:00:00.000Z',
      }),
    ]);

    const state = await resolveServerGlobalProject({ userId: 'user-1' });
    expect(state.projects).toEqual([
      { id: 'proj-1', key: 'ALPHA', name: 'Alpha', logoUrl: null },
    ]);
    expect(state.activeProjectId).toBeNull();
    expect(state.source).toBe('default-all');
    expect(state.shouldClearStaleCookie).toBe(true);
  });

  it('returns unauthorized without falling back for inaccessible explicit routes while authorizing archived routes', async () => {
    cookieGetMock.mockReturnValue({
      value: encodeGlobalProjectCookie({
        userId: 'user-1',
        projectId: 'proj-1',
      }),
    });
    getAccessibleProjectListMock.mockResolvedValue([
      makeProject({ id: 'proj-1', key: 'ALPHA', name: 'Alpha' }),
      makeProject({
        id: 'proj-archived',
        key: 'ARC',
        name: 'Archived',
        status: 'archived',
      }),
    ]);

    const denied = await resolveServerGlobalProject({
      userId: 'user-1',
      routeScope: { kind: 'project', projectKey: 'SECRET' },
    });
    expect(denied.activeProjectId).toBeNull();
    expect(denied.isExplicitRouteUnauthorized).toBe(true);
    expect(denied.source).toBe('route-unauthorized');

    const archivedRoute = await resolveServerGlobalProject({
      userId: 'user-1',
      routeScope: { kind: 'project', projectKey: 'ARC' },
    });
    expect(archivedRoute.isExplicitRouteUnauthorized).toBe(false);
    expect(archivedRoute.isActiveProjectArchived).toBe(true);
    expect(archivedRoute.activeProjectId).toBe('proj-archived');
    expect(archivedRoute.projects).toEqual([
      { id: 'proj-1', key: 'ALPHA', name: 'Alpha', logoUrl: null },
    ]);

    const unauth = await resolveServerGlobalProject({
      userId: null,
      routeScope: { kind: 'project', projectKey: 'ALPHA' },
    });
    expect(unauth.isExplicitRouteUnauthorized).toBe(true);
    expect(unauth.activeProjectId).toBeNull();
  });
});
