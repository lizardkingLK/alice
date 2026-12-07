import { getSprintsPaginatedServer } from '@/app/sprints/_services/sprints.reads.server';
import { getSprintBurndownServer } from '@/app/sprints/_services/sprints.reads.burndown.server';
import type { Sprint } from '@/app/sprints/_services/sprints.mutations.client';
import { safeServerFetch } from '@/lib/safe-server-fetch';
import { SprintStatusEnum } from '@repo/types';
import type { SprintBurndownPayload } from '@repo/types';

export type DashboardBurndownSprint = Pick<Sprint, 'id' | 'name' | 'status'> & {
  project?: { id: string; name: string } | null;
};

export type DashboardBurndownBootstrap = {
  readonly sprints: DashboardBurndownSprint[];
  readonly defaultSprintId: string | null;
  readonly burndown: SprintBurndownPayload | null;
};

const EMPTY_SPRINTS = {
  sprints: [] as Awaited<
    ReturnType<typeof getSprintsPaginatedServer>
  >['sprints'],
  pagination: {
    page: 1,
    limit: 50,
    totalCount: 0,
    totalPages: 1,
  },
};

export type GetDashboardBurndownBootstrapOptions = {
  readonly projectId?: string | null;
  readonly projectIds?: readonly string[];
};

/**
 * Prefetch candidates + default Ongoing burndown for the dashboard widget,
 * scoped to the effective global project (or all authorized active projects).
 */
export async function getDashboardBurndownBootstrap(
  options?: GetDashboardBurndownBootstrapOptions
): Promise<DashboardBurndownBootstrap> {
  if (
    !options?.projectId &&
    options?.projectIds &&
    options.projectIds.length === 0
  ) {
    return { sprints: [], defaultSprintId: null, burndown: null };
  }

  let sprintScope:
    { readonly projectId?: string; readonly projectIds?: string[] } | undefined;
  if (options?.projectId) {
    sprintScope = { projectId: options.projectId };
  } else if (options?.projectIds) {
    sprintScope = { projectIds: [...options.projectIds] };
  }

  const { sprints } = await safeServerFetch(
    getSprintsPaginatedServer('active', 1, 50, undefined, sprintScope),
    EMPTY_SPRINTS,
    'fetch dashboard burndown sprints'
  );

  const candidates: DashboardBurndownSprint[] = sprints
    .filter(
      (sprint) =>
        sprint.status === SprintStatusEnum.Active ||
        sprint.status === SprintStatusEnum.Planned
    )
    .map((sprint) => ({
      id: sprint.id,
      name: sprint.name,
      status: sprint.status,
      project: sprint.project
        ? { id: sprint.project.id, name: sprint.project.name }
        : null,
    }));

  const defaultSprint =
    candidates.find((sprint) => sprint.status === SprintStatusEnum.Active) ??
    candidates[0];

  if (!defaultSprint) {
    return { sprints: candidates, defaultSprintId: null, burndown: null };
  }

  const burndown = await safeServerFetch(
    getSprintBurndownServer(defaultSprint.id),
    null,
    'fetch dashboard burndown series'
  );

  return {
    sprints: candidates,
    defaultSprintId: defaultSprint.id,
    burndown,
  };
}
