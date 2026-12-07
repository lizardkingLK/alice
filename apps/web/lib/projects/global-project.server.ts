import { cache } from 'react';
import { cookies } from 'next/headers';
import type { Project } from '@/app/projects/_services/projects.mutations.shared';
import { getDbUser } from '@/lib/auth';
import { getAccessibleProjectList } from '@/lib/projects/accessible-project-list';
import { filterActiveProjects } from '@/lib/projects/active-projects';
import {
  GLOBAL_PROJECT_COOKIE_NAME,
  toGlobalProjectOptions,
  type GlobalProjectOption,
} from '@/lib/projects/global-project-cookie';
import {
  resolveGlobalProjectSelection,
  type ExplicitRouteProjectScope,
  type ResolvedGlobalProjectState,
} from '@/lib/projects/resolve-global-project';
import { safeServerFetch } from '@/lib/safe-server-fetch';

/** Request-deduplicated read of the raw `alice_active_project` cookie. */
const readGlobalProjectCookieServer = cache(
  async (): Promise<string | null> => {
    const store = await cookies();
    return store.get(GLOBAL_PROJECT_COOKIE_NAME)?.value ?? null;
  }
);

/**
 * Request-deduplicated read of authorized active projects for `userId`.
 * Reuses `getAccessibleProjectList` + `filterActiveProjects`.
 */
export const getRequestAccessibleActiveProjects = cache(
  async (userId: string): Promise<Project[]> => {
    if (!userId) {
      return [];
    }

    const accessible = await safeServerFetch(
      getAccessibleProjectList(userId),
      [],
      'load accessible projects for global project state'
    );
    return filterActiveProjects(accessible);
  }
);

/**
 * Resolve and validate the global project selection on the server.
 * Never falls back to another project when an explicit route is unauthorized.
 */
export async function resolveServerGlobalProject(options?: {
  readonly userId?: string | null;
  readonly routeScope?: ExplicitRouteProjectScope;
}): Promise<ResolvedGlobalProjectState> {
  const userId =
    options?.userId !== undefined
      ? options.userId
      : ((await getDbUser())?.id ?? null);

  const [rawCookie, activeProjects] = await Promise.all([
    readGlobalProjectCookieServer(),
    userId ? getRequestAccessibleActiveProjects(userId) : Promise.resolve([]),
  ]);

  return resolveGlobalProjectSelection({
    userId,
    accessibleActiveProjects: toGlobalProjectOptions(activeProjects),
    rawCookie,
    routeScope: options?.routeScope,
  });
}

export type AuthorizedRouteProjectResult =
  | {
      readonly authorized: true;
      readonly project: GlobalProjectOption;
      readonly state: ResolvedGlobalProjectState;
    }
  | {
      readonly authorized: false;
      readonly reason: 'unauthenticated' | 'unauthorized';
      readonly state: ResolvedGlobalProjectState;
    };

/**
 * Validate an explicit project route against the viewer's authorized active
 * projects without falling back to the cookie or another project.
 * Callers can render `<ProjectWorkspaceAccessDenied />` when `!authorized`.
 */
export async function resolveAuthorizedRouteProject(options: {
  readonly userId?: string | null;
  readonly projectId?: string | null;
  readonly projectKey?: string | null;
}): Promise<AuthorizedRouteProjectResult> {
  const userId =
    options.userId !== undefined
      ? options.userId
      : ((await getDbUser())?.id ?? null);

  const state = await resolveServerGlobalProject({
    userId,
    routeScope: {
      kind: 'project',
      projectId: options.projectId,
      projectKey: options.projectKey,
    },
  });

  if (!userId) {
    return { authorized: false, reason: 'unauthenticated', state };
  }

  if (state.isExplicitRouteUnauthorized || !state.activeProjectId) {
    return { authorized: false, reason: 'unauthorized', state };
  }

  const project = state.projects.find((p) => p.id === state.activeProjectId);
  if (!project) {
    return { authorized: false, reason: 'unauthorized', state };
  }

  return { authorized: true, project, state };
}
