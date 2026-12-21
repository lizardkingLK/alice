import { getDbUser } from '@/lib/auth';
import { IssuesWorkspace } from '@/app/issues/_components/issues-workspace';
import { getIssuesPaginatedServer } from '@/app/issues/_services/issues.reads.server';
import type {
  IssueState,
  PaginatedIssues,
} from '@/app/issues/_types/issues.types';
import { getAccessibleProjectList } from '@/lib/projects/accessible-project-list';
import { filterActiveProjects } from '@/lib/projects/active-projects';
import { resolveServerGlobalProject } from '@/lib/projects/global-project.server';
import { listAccessibleProjectIds } from '@/lib/projects/project-workspace-access';
import { parseExplicitProjectScope } from '@/lib/projects/resolve-global-project';
import { safeServerFetch } from '@/lib/safe-server-fetch';
import {
  parseOptionalFilterId,
  parseStandardParams,
  type RawSearchParams,
} from '@/lib/search-params';

const EMPTY_ISSUES: PaginatedIssues = {
  data: [],
  totalCount: 0,
  page: 1,
  limit: 20,
  totalPages: 1,
};

function parseIssueStateFilter(value?: string): 'all' | IssueState {
  if (value === 'open' || value === 'closed') {
    return value;
  }
  return 'all';
}

type IssuesDataProps = {
  readonly searchParams: Promise<RawSearchParams>;
};

export async function IssuesData({ searchParams }: Readonly<IssuesDataProps>) {
  const resolvedSearchParams = await searchParams;
  const { page, limit, search } = parseStandardParams(resolvedSearchParams, 20);
  const stateFilter = parseIssueStateFilter(resolvedSearchParams.state);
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

  const [issuesData, projects] = await Promise.all([
    isUnauthorizedExplicitProject
      ? Promise.resolve(EMPTY_ISSUES)
      : getIssuesPaginatedServer(page, limit, {
          projectId: effectiveProjectId,
          state: stateFilter === 'all' ? undefined : stateFilter,
          search: search || undefined,
        }).catch((error: unknown) => {
          fetchError =
            error instanceof Error ? error.message : 'Failed to fetch issues.';
          console.error('error. failed to fetch issues list:', fetchError);
          return EMPTY_ISSUES;
        }),
    dbUser
      ? safeServerFetch(
          getAccessibleProjectList(dbUser.id),
          [],
          'fetch projects for issues workspace'
        )
      : Promise.resolve([]),
  ]);

  return (
    <IssuesWorkspace
      issues={issuesData.data}
      pagination={{
        page: issuesData.page,
        limit: issuesData.limit,
        totalCount: issuesData.totalCount,
        totalPages: issuesData.totalPages,
      }}
      projects={filterActiveProjects(projects)}
      stateFilter={stateFilter}
      search={search}
      userRole={dbUser?.role ?? 'member'}
      error={fetchError}
      effectiveProjectId={effectiveProjectId}
    />
  );
}
