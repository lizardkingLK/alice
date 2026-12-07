import { cache } from 'react';
import { cookies } from 'next/headers';
import type { Project } from '@/app/projects/_services/projects.mutations.shared';
import { getDbUser } from '@/lib/auth';
import { getAccessibleProjectList } from '@/lib/projects/accessible-project-list';
import { filterActiveProjects } from '@/lib/projects/active-projects';
import {
  GLOBAL_PROJECT_COOKIE_NAME,
  toGlobalProjectOptions,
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
 * Request-deduplicated read of all authorized non-deleted projects (active + archived).
 */
const getRequestAccessibleProjects = cache(
  async (userId: string): Promise<Project[]> => {
    if (!userId) {
      return [];
    }

    const accessible = await safeServerFetch(
      getAccessibleProjectList(userId),
      [],
      'load accessible projects for global project state'
    );
    return accessible.filter((project) => !project.deleted_at);
  }
);

/**
 * Request-deduplicated read of authorized active projects for `userId`.
 * Reuses `getAccessibleProjectList` + `filterActiveProjects`.
 */
export const getRequestAccessibleActiveProjects = cache(
  async (userId: string): Promise<Project[]> => {
    const accessible = await getRequestAccessibleProjects(userId);
    return filterActiveProjects(accessible);
  }
);

/**
 * Resolve and validate the global project selection on the server.
 * - Switcher list and saved cookies only accept authorized active projects.
 * - Explicit route scopes may authorize archived non-deleted projects without
 *   exposing them in the active switcher list.
 * - Never falls back to another project when an explicit route is unauthorized.
 */
export async function resolveServerGlobalProject(options?: {
  readonly userId?: string | null;
  readonly routeScope?: ExplicitRouteProjectScope;
}): Promise<ResolvedGlobalProjectState> {
  const userId =
    options?.userId !== undefined
      ? options.userId
      : ((await getDbUser())?.id ?? null);

  const [rawCookie, accessibleProjects] = await Promise.all([
    readGlobalProjectCookieServer(),
    userId ? getRequestAccessibleProjects(userId) : Promise.resolve([]),
  ]);

  const activeProjects = filterActiveProjects(accessibleProjects);

  return resolveGlobalProjectSelection({
    userId,
    accessibleActiveProjects: toGlobalProjectOptions(activeProjects),
    accessibleAuthorizedProjects: toGlobalProjectOptions(accessibleProjects),
    rawCookie,
    routeScope: options?.routeScope,
  });
}
