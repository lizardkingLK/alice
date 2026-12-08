import { getDbUser } from '@/lib/auth';
import { SprintsWorkspace } from '@/app/sprints/_components/sprints-workspace';
import { getSprintsPaginatedServer } from '@/app/sprints/_services/sprints.reads.server';
import { getAccessibleProjectList } from '@/lib/projects/accessible-project-list';
import { filterActiveProjects } from '@/lib/projects/active-projects';
import { resolveServerGlobalProject } from '@/lib/projects/global-project.server';
import { listAccessibleProjectIds } from '@/lib/projects/project-workspace-access';
import { parseExplicitProjectScope } from '@/lib/projects/resolve-global-project';
import { safeServerFetch } from '@/lib/safe-server-fetch';
import {
  parseOptionalFilterId,
  parseStandardParams,
  parseSprintListStatus,
  type RawSearchParams,
} from '@/lib/search-params';
import type { PaginatedSprints } from '@/app/sprints/_services/sprints.mutations.client';

const EMPTY_SPRINTS: PaginatedSprints = {
  sprints: [],
  pagination: { page: 1, limit: 5, totalCount: 0, totalPages: 1 },
};

type SprintsDataProps = {
  readonly searchParams: Promise<RawSearchParams>;
};

export async function SprintsData({
  searchParams,
}: Readonly<SprintsDataProps>) {
  const resolvedSearchParams = await searchParams;
  const { page, limit, search } = parseStandardParams(resolvedSearchParams, 5);
  const status = parseSprintListStatus(resolvedSearchParams);
  const rawProject = Array.isArray(resolvedSearchParams.project)
    ? resolvedSearchParams.project[0]
    : resolvedSearchParams.project;
  const explicitProjectId = parseOptionalFilterId(resolvedSearchParams.project);
  const routeScope = parseExplicitProjectScope({ projectId: rawProject });

  let fetchError: string | null = null;

  const dbUser = await getDbUser();
  const [accessibleIds, globalProjectState] = await Promise.all([
    dbUser ? listAccessibleProjectIds(dbUser.id) : Promise.resolve([]),
    resolveServerGlobalProject({
      userId: dbUser?.id ?? null,
      routeScope,
    }),
  ]);

  let effectiveProjectId: string | undefined;
  if (routeScope.kind === 'none') {
    effectiveProjectId = globalProjectState.activeProjectId ?? undefined;
  } else if (
    routeScope.kind === 'project' &&
    explicitProjectId &&
    accessibleIds.includes(explicitProjectId)
  ) {
    effectiveProjectId = explicitProjectId;
  }
  const isUnauthorizedExplicitProject =
    routeScope.kind === 'project' && !effectiveProjectId;

  const [sprintsData, projects] = await Promise.all([
    isUnauthorizedExplicitProject
      ? Promise.resolve(EMPTY_SPRINTS)
      : getSprintsPaginatedServer(status, page, limit, search, {
          projectId: effectiveProjectId,
          projectIds: accessibleIds,
        }).catch((error: unknown) => {
          fetchError =
            error instanceof Error ? error.message : 'Failed to fetch sprints.';
          console.error('error. failed to fetch sprints list:', fetchError);
          return EMPTY_SPRINTS;
        }),
    dbUser
      ? safeServerFetch(
          getAccessibleProjectList(dbUser.id),
          [],
          'fetch projects for sprint form'
        )
      : Promise.resolve([]),
  ]);

  const userRole = dbUser?.role ?? 'member';

  return (
    <SprintsWorkspace
      sprints={sprintsData.sprints}
      pagination={sprintsData.pagination}
      projects={filterActiveProjects(projects)}
      filterTab={status}
      projectFilter={effectiveProjectId ?? 'all'}
      search={search}
      userRole={userRole}
      currentUserId={dbUser?.id}
      error={fetchError}
    />
  );
}
