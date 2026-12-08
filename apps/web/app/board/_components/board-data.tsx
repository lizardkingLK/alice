import { BoardWorkspace } from '@/app/board/_components/board-workspace';
import { getBoardTransitionActorContext } from '@/app/board/_helpers/board-actor-context.server';
import type { BoardTransitionAuthRule } from '@/app/board/_helpers/board-transition-auth';
import { EMPTY_ACTIVE_SPRINTS_PAGE } from '@/app/board/_services/board.reads.defaults.server';
import {
  getProjectMembersByProjectIds,
  type ProjectMembersByProjectId,
} from '@/app/projects/_services/projects.reads.server';
import { getSprintsPaginatedServer } from '@/app/sprints/_services/sprints.reads.server';
import { getUserList } from '@/app/users/_services/users.reads.server';
import { getWorkItems } from '@/app/work-items/_services/work-items.reads.server';
import { DEFAULT_BOARD_COLUMNS } from '@/app/work-items/_helpers/work-item-status';
import { getDbUser } from '@/lib/auth';
import type { Project } from '@/app/projects/_services/projects.mutations.shared';
import { getAccessibleProjectList } from '@/lib/projects/accessible-project-list';
import { filterActiveProjects } from '@/lib/projects/active-projects';
import { listAccessibleProjectIds } from '@/lib/projects/project-workspace-access';
import { safeServerFetch } from '@/lib/safe-server-fetch';
import {
  parseBoardPageTab,
  parseBoardWorkflowId,
  parseWorkItemFilters,
  type RawSearchParams,
} from '@/lib/search-params';
import { createClient } from '@/lib/supabase/server';
import {
  resolveProjectBoardRuntime,
  type BoardColumn,
  type BoardWorkflowTab,
  type TransitionRuleActorContext,
} from '@repo/types/api/v1';

type ProjectBoardLoadResult = {
  readonly columns: BoardColumn[];
  readonly usesCustomBoardConfig: boolean;
  readonly workflowTabs: readonly BoardWorkflowTab[];
  readonly activeWorkflowId: string | null;
  readonly boardMode: 'workflow' | 'legacy' | 'default';
  readonly transitionAuthRules: readonly BoardTransitionAuthRule[];
};

async function getProjectBoardRuntime(
  projectId: string,
  requestedWorkflowId: string | undefined
): Promise<ProjectBoardLoadResult> {
  const fallback: ProjectBoardLoadResult = {
    columns: DEFAULT_BOARD_COLUMNS,
    usesCustomBoardConfig: false,
    workflowTabs: [],
    activeWorkflowId: null,
    boardMode: 'default',
    transitionAuthRules: [],
  };

  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('projects')
      .select('workflow_config')
      .eq('id', projectId)
      .single();

    if (error) {
      console.error(
        `error. failed to fetch workflow_config for project ${projectId}:`,
        error.message
      );
      return fallback;
    }

    const runtime = resolveProjectBoardRuntime(
      data.workflow_config,
      requestedWorkflowId
    );

    if (runtime.kind === 'workflow') {
      return {
        columns: runtime.columns,
        usesCustomBoardConfig: true,
        workflowTabs: runtime.tabs,
        activeWorkflowId: runtime.activeWorkflow.id,
        boardMode: 'workflow',
        transitionAuthRules: runtime.activeWorkflow.graph.edges.map((edge) => ({
          from: edge.from,
          to: edge.to,
          allowAnyOf: edge.allowAnyOf,
        })),
      };
    }

    if (runtime.kind === 'legacy') {
      return {
        columns: runtime.columns,
        usesCustomBoardConfig: true,
        workflowTabs: [],
        activeWorkflowId: null,
        boardMode: 'legacy',
        transitionAuthRules: [],
      };
    }

    return fallback;
  } catch (error) {
    console.error(
      `error. failed to fetch workflow_config for project ${projectId}:`,
      error
    );
    return fallback;
  }
}

type BoardDataProps = {
  readonly searchParams: Promise<RawSearchParams>;
};

function shouldSkipBoardWorkItems(
  activeTab: ReturnType<typeof parseBoardPageTab>,
  accessibleIds: readonly string[],
  isUnauthorizedExplicitProject: boolean
): boolean {
  return (
    activeTab === 'calendar' ||
    accessibleIds.length === 0 ||
    isUnauthorizedExplicitProject
  );
}

function resolveBoardProjects(
  projects: Project[],
  scopedProjectId: string | undefined
): Project[] {
  const activeProjects = filterActiveProjects(projects);
  const archivedScopedProject =
    scopedProjectId && !activeProjects.some((p) => p.id === scopedProjectId)
      ? projects.find(
          (project) => project.id === scopedProjectId && !project.deleted_at
        )
      : undefined;

  if (!archivedScopedProject) {
    return activeProjects;
  }

  return [...activeProjects, archivedScopedProject];
}

export async function BoardData({ searchParams }: Readonly<BoardDataProps>) {
  const resolvedSearchParams = await searchParams;
  const activeTab = parseBoardPageTab(resolvedSearchParams.tab);
  const requestedWorkflowId = parseBoardWorkflowId(
    resolvedSearchParams.workflow
  );
  const { projectId, sprintId } = parseWorkItemFilters(resolvedSearchParams);
  const dbUser = await getDbUser();

  const accessibleIds = dbUser ? await listAccessibleProjectIds(dbUser.id) : [];

  const scopedProjectId =
    projectId && accessibleIds.includes(projectId) ? projectId : undefined;
  const isUnauthorizedExplicitProject = Boolean(projectId) && !scopedProjectId;
  const skipWorkItems = shouldSkipBoardWorkItems(
    activeTab,
    accessibleIds,
    isUnauthorizedExplicitProject
  );

  const [projects, sprintsResult, workItems, users, projectMembersByProjectId] =
    await Promise.all([
      dbUser
        ? safeServerFetch(
            getAccessibleProjectList(dbUser.id),
            [],
            'fetch projects for board'
          )
        : Promise.resolve([]),
      safeServerFetch(
        getSprintsPaginatedServer('active', 1, 100),
        EMPTY_ACTIVE_SPRINTS_PAGE,
        'fetch sprints for board'
      ),
      skipWorkItems
        ? Promise.resolve([])
        : safeServerFetch(
            getWorkItems({
              projectId: scopedProjectId,
              sprintId,
              ...(scopedProjectId ? {} : { projectIds: accessibleIds }),
            }),
            [],
            'fetch work items for board'
          ),
      activeTab === 'calendar'
        ? safeServerFetch(getUserList(), [], 'fetch users for board calendar')
        : Promise.resolve([]),
      accessibleIds.length === 0
        ? Promise.resolve({} as ProjectMembersByProjectId)
        : safeServerFetch(
            getProjectMembersByProjectIds(accessibleIds),
            {} as ProjectMembersByProjectId,
            'fetch project members for board assignee filter'
          ),
    ]);

  const boardProjects = resolveBoardProjects(projects, scopedProjectId);
  const sprints = sprintsResult.sprints.filter(
    (sprint) => !sprint.project?.id || accessibleIds.includes(sprint.project.id)
  );

  const boardConfig = scopedProjectId
    ? await getProjectBoardRuntime(scopedProjectId, requestedWorkflowId)
    : {
        columns: DEFAULT_BOARD_COLUMNS,
        usesCustomBoardConfig: false,
        workflowTabs: [],
        activeWorkflowId: null,
        boardMode: 'default' as const,
        transitionAuthRules: [] as const,
      };

  let transitionActor: TransitionRuleActorContext | null = null;
  if (dbUser && scopedProjectId) {
    transitionActor = await safeServerFetch(
      getBoardTransitionActorContext(dbUser.id, scopedProjectId, dbUser.role),
      null,
      'fetch board transition actor context'
    );
  }

  const boardItems = workItems.filter((item) => item.status !== 'Draft');

  return (
    <BoardWorkspace
      boardColumns={boardConfig.columns}
      usesCustomBoardConfig={boardConfig.usesCustomBoardConfig}
      workflowTabs={boardConfig.workflowTabs}
      activeWorkflowId={boardConfig.activeWorkflowId}
      boardMode={boardConfig.boardMode}
      transitionAuthRules={boardConfig.transitionAuthRules}
      transitionActor={transitionActor}
      initialWorkItems={boardItems}
      projects={boardProjects}
      sprints={sprints}
      users={users}
      projectMembersByProjectId={projectMembersByProjectId}
      projectFilter={scopedProjectId ?? ''}
      sprintFilter={sprintId ?? ''}
      allowAllFilters
      userId={dbUser?.id ?? null}
      needsClientBootstrap={false}
    />
  );
}
