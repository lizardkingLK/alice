import {
  GLOBAL_PROJECT_ALL,
  readGlobalProjectCookieForUser,
  type GlobalProjectOption,
} from '@/lib/projects/global-project-cookie';

export type ExplicitRouteProjectScope =
  | { readonly kind: 'none' }
  | { readonly kind: 'all' }
  | {
      readonly kind: 'project';
      readonly projectId?: string | null;
      readonly projectKey?: string | null;
    };

export type GlobalProjectResolutionSource =
  'route' | 'explicit-all' | 'cookie' | 'default-all' | 'route-unauthorized';

export type ResolvedGlobalProjectState = {
  /** Effective active project ID for the current view (`null` for All Projects or unauthorized route). */
  readonly activeProjectId: string | null;
  /** Effective active project key resolved strictly from current authorized project data. */
  readonly activeProjectKey: string | null;
  /** Effective active project metadata (may be an authorized archived project on a route override). */
  readonly activeProject: GlobalProjectOption | null;
  /** True when the effective route project is an authorized archived project (excluded from switcher list). */
  readonly isActiveProjectArchived: boolean;
  /** Validated saved preference from cookie (`null` for All Projects / none / invalid). */
  readonly savedProjectId: string | null;
  /** Validated saved project key resolved strictly from current authorized project data. */
  readonly savedProjectKey: string | null;
  /** Authorized active projects available to the signed-in user in the switcher. */
  readonly projects: readonly GlobalProjectOption[];
  /** Precedence source that determined the effective selection. */
  readonly source: GlobalProjectResolutionSource;
  /** True when an explicit route scope (deep link or explicit All Projects) overrides the saved cookie. */
  readonly isRouteOverride: boolean;
  /** True when an explicit route targeted an invalid, deleted, or unauthorized project. */
  readonly isExplicitRouteUnauthorized: boolean;
  /** True when a cookie was present but invalid, mismatched user, or no longer accessible/active. */
  readonly shouldClearStaleCookie: boolean;
};

function normalizeTrimmed(value: string | null | undefined): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Normalize optional route inputs into an `ExplicitRouteProjectScope`.
 * Recognizes `"all"` (case-insensitive) as an explicit All Projects scope.
 */
export function parseExplicitProjectScope(input?: {
  readonly projectId?: string | null;
  readonly projectKey?: string | null;
  readonly explicitAll?: boolean;
}): ExplicitRouteProjectScope {
  if (!input) {
    return { kind: 'none' };
  }

  if (input.explicitAll) {
    return { kind: 'all' };
  }

  const projectId = normalizeTrimmed(input.projectId);
  const projectKey = normalizeTrimmed(input.projectKey);

  if (
    projectId?.toLowerCase() === GLOBAL_PROJECT_ALL ||
    projectKey?.toLowerCase() === GLOBAL_PROJECT_ALL
  ) {
    return { kind: 'all' };
  }

  if (projectId || projectKey) {
    return {
      kind: 'project',
      ...(projectId ? { projectId } : {}),
      ...(projectKey ? { projectKey } : {}),
    };
  }

  return { kind: 'none' };
}

function findAuthorizedProject(
  projects: readonly GlobalProjectOption[],
  target: {
    readonly projectId?: string | null;
    readonly projectKey?: string | null;
  }
): GlobalProjectOption | null {
  const projectId = normalizeTrimmed(target.projectId);
  if (projectId) {
    return projects.find((project) => project.id === projectId) ?? null;
  }

  const projectKey = normalizeTrimmed(target.projectKey)?.toUpperCase();
  if (projectKey) {
    return (
      projects.find((project) => project.key.toUpperCase() === projectKey) ??
      null
    );
  }

  return null;
}

/**
 * Resolve effective and saved global project state with strict precedence:
 * 1. Authorized explicit route scope (invalid/inaccessible route does NOT fall back)
 * 2. Explicit All Projects
 * 3. Validated user-scoped cookie (active projects only)
 * 4. All Projects (default)
 *
 * Project keys are always derived from current authorized project data.
 */
export function resolveGlobalProjectSelection(options: {
  readonly userId: string | null | undefined;
  readonly accessibleActiveProjects: readonly GlobalProjectOption[];
  /**
   * All non-deleted projects the user is authorized to access (including archived).
   * Used solely to authorize explicit route scopes without adding archived projects
   * to the active switcher list or allowing them as saved cookie preferences.
   */
  readonly accessibleAuthorizedProjects?: readonly GlobalProjectOption[];
  readonly rawCookie: string | null | undefined;
  readonly routeScope?: ExplicitRouteProjectScope;
}): ResolvedGlobalProjectState {
  const { userId, accessibleActiveProjects, rawCookie } = options;
  const authorizedProjects =
    options.accessibleAuthorizedProjects ?? accessibleActiveProjects;
  const routeScope = options.routeScope ?? { kind: 'none' };
  const hasRawCookie =
    typeof rawCookie === 'string' && rawCookie.trim().length > 0;

  const cookieProjectId = readGlobalProjectCookieForUser(rawCookie, userId);
  const savedProject = cookieProjectId
    ? (accessibleActiveProjects.find((p) => p.id === cookieProjectId) ?? null)
    : null;

  const shouldClearStaleCookie = hasRawCookie && savedProject === null;
  const savedProjectId = savedProject?.id ?? null;
  const savedProjectKey = savedProject?.key ?? null;

  if (routeScope.kind === 'project') {
    const matchedActive = findAuthorizedProject(
      accessibleActiveProjects,
      routeScope
    );
    if (matchedActive) {
      return {
        activeProjectId: matchedActive.id,
        activeProjectKey: matchedActive.key,
        activeProject: matchedActive,
        isActiveProjectArchived: false,
        savedProjectId,
        savedProjectKey,
        projects: accessibleActiveProjects,
        source: 'route',
        isRouteOverride: true,
        isExplicitRouteUnauthorized: false,
        shouldClearStaleCookie,
      };
    }

    const matchedArchived = findAuthorizedProject(
      authorizedProjects,
      routeScope
    );
    if (matchedArchived) {
      return {
        activeProjectId: matchedArchived.id,
        activeProjectKey: matchedArchived.key,
        activeProject: matchedArchived,
        isActiveProjectArchived: true,
        savedProjectId,
        savedProjectKey,
        projects: accessibleActiveProjects,
        source: 'route',
        isRouteOverride: true,
        isExplicitRouteUnauthorized: false,
        shouldClearStaleCookie,
      };
    }

    return {
      activeProjectId: null,
      activeProjectKey: null,
      activeProject: null,
      isActiveProjectArchived: false,
      savedProjectId,
      savedProjectKey,
      projects: accessibleActiveProjects,
      source: 'route-unauthorized',
      isRouteOverride: true,
      isExplicitRouteUnauthorized: true,
      shouldClearStaleCookie,
    };
  }

  if (routeScope.kind === 'all') {
    return {
      activeProjectId: null,
      activeProjectKey: null,
      activeProject: null,
      isActiveProjectArchived: false,
      savedProjectId,
      savedProjectKey,
      projects: accessibleActiveProjects,
      source: 'explicit-all',
      isRouteOverride: true,
      isExplicitRouteUnauthorized: false,
      shouldClearStaleCookie,
    };
  }

  if (savedProject) {
    return {
      activeProjectId: savedProject.id,
      activeProjectKey: savedProject.key,
      activeProject: savedProject,
      isActiveProjectArchived: false,
      savedProjectId,
      savedProjectKey,
      projects: accessibleActiveProjects,
      source: 'cookie',
      isRouteOverride: false,
      isExplicitRouteUnauthorized: false,
      shouldClearStaleCookie,
    };
  }

  return {
    activeProjectId: null,
    activeProjectKey: null,
    activeProject: null,
    isActiveProjectArchived: false,
    savedProjectId: null,
    savedProjectKey: null,
    projects: accessibleActiveProjects,
    source: 'default-all',
    isRouteOverride: false,
    isExplicitRouteUnauthorized: false,
    shouldClearStaleCookie,
  };
}
