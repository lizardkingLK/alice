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
  /** Validated saved preference from cookie (`null` for All Projects / none / invalid). */
  readonly savedProjectId: string | null;
  /** Validated saved project key resolved strictly from current authorized project data. */
  readonly savedProjectKey: string | null;
  /** Authorized active projects available to the signed-in user. */
  readonly projects: readonly GlobalProjectOption[];
  /** Precedence source that determined the effective selection. */
  readonly source: GlobalProjectResolutionSource;
  /** True when an explicit route scope (deep link or explicit All Projects) overrides the saved cookie. */
  readonly isRouteOverride: boolean;
  /** True when an explicit route targeted an invalid, inactive, or unauthorized project. */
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
 * 3. Validated user-scoped cookie
 * 4. All Projects (default)
 *
 * Project keys are always derived from `accessibleActiveProjects`.
 */
export function resolveGlobalProjectSelection(options: {
  readonly userId: string | null | undefined;
  readonly accessibleActiveProjects: readonly GlobalProjectOption[];
  readonly rawCookie: string | null | undefined;
  readonly routeScope?: ExplicitRouteProjectScope;
}): ResolvedGlobalProjectState {
  const { userId, accessibleActiveProjects, rawCookie } = options;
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
    const matched = findAuthorizedProject(accessibleActiveProjects, routeScope);
    if (matched) {
      return {
        activeProjectId: matched.id,
        activeProjectKey: matched.key,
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
    savedProjectId: null,
    savedProjectKey: null,
    projects: accessibleActiveProjects,
    source: 'default-all',
    isRouteOverride: false,
    isExplicitRouteUnauthorized: false,
    shouldClearStaleCookie,
  };
}
