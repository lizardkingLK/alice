import { DashboardChartsSlider } from '@/app/dashboard/_components/dashboard-charts-slider';
import { DashboardOverview } from '@/app/dashboard/_components/dashboard-overview';
import { DashboardOverviewHome } from '@/app/dashboard/_components/dashboard-overview-home';
import { getDashboardBurndownBootstrap } from '@/app/dashboard/_services/dashboard.reads.burndown.server';
import { getProductivityDashboardBootstrap } from '@/app/dashboard/_services/dashboard.reads.productivity.server';
import { readProductivityDashboardPreferencesBootstrap } from '@/app/dashboard/_helpers/productivity-dashboard-preferences-cookie.server';
import { prefetchDashboardSlideChartSeries } from '@/app/charts/_helpers/charts-dashboard-series-prefetch';
import { listDashboardChartSlides } from '@/app/charts/_services/charts.reads.server';
import { getDbUser } from '@/lib/auth';
import { safeServerFetch } from '@/lib/safe-server-fetch';
import { getAccessibleProjectList } from '@/lib/projects/accessible-project-list';
import { filterActiveProjects } from '@/lib/projects/active-projects';
import { resolveServerGlobalProject } from '@/lib/projects/global-project.server';
import { EMPTY_ACTIVE_SPRINTS_PAGE } from '@/app/board/_services/board.reads.defaults.server';
import { getSprintsPaginatedServer } from '@/app/sprints/_services/sprints.reads.server';
import type { RawSearchParams } from '@/lib/search-params';

function isMockOverviewFlag(value: string | string[] | undefined): boolean {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw === '1' || raw === 'true';
}

type DashboardOverviewDataProps = {
  readonly searchParams: Promise<RawSearchParams>;
};

/** Async RSC — owns overview data so the shell can stream first. */
export async function DashboardOverviewData({
  searchParams,
}: Readonly<DashboardOverviewDataProps>) {
  const params = await searchParams;
  const dbUser = await getDbUser();
  const globalProjectState = await resolveServerGlobalProject({
    userId: dbUser?.id ?? null,
  });

  if (isMockOverviewFlag(params.mockOverview)) {
    const burndownBootstrap = await getDashboardBurndownBootstrap({
      projectId: globalProjectState.activeProjectId,
      projectIds: globalProjectState.projects.map((project) => project.id),
    });
    return <DashboardOverview burndownBootstrap={burndownBootstrap} />;
  }

  if (!dbUser) {
    return <DashboardChartsSlider slides={[]} />;
  }

  const [slides, projects, sprintsResult, prefsBootstrap] = await Promise.all([
    safeServerFetch(
      listDashboardChartSlides(dbUser.id),
      [],
      'fetch dashboard chart slides'
    ),
    safeServerFetch(
      getAccessibleProjectList(dbUser.id),
      [],
      'fetch projects for dashboard slides'
    ),
    safeServerFetch(
      getSprintsPaginatedServer('active', 1, 100),
      EMPTY_ACTIVE_SPRINTS_PAGE,
      'fetch sprints for dashboard slides'
    ),
    readProductivityDashboardPreferencesBootstrap(),
  ]);

  const activeProjects = filterActiveProjects(projects);
  const activeProjectIds = activeProjects.map((project) => project.id);

  const [productivityBootstrap, prefetchedSeries] = await Promise.all([
    safeServerFetch(
      getProductivityDashboardBootstrap(dbUser.id, {
        projects,
        projectId: globalProjectState.activeProjectId,
        projectIds: activeProjectIds,
      }),
      {
        myWork: { assignedOpen: 0, pendingStories: 0, inProgress: 0 },
        projects: [],
        docs: [],
        wipItems: [],
        unreadNotifications: [],
        completion: { doneCount: 0, totalCount: 0, percent: 0 },
        chatModels: [],
        chatAgents: [],
        preferredChatAgentId: null,
      },
      'fetch productivity dashboard bootstrap'
    ),
    prefetchDashboardSlideChartSeries(slides[0]),
  ]);

  const accessibleProjects = activeProjects.map((project) => ({
    id: project.id,
    name: project.name,
  }));
  const accessibleSprints = sprintsResult.sprints.flatMap((sprint) =>
    sprint.project?.id
      ? [
          {
            id: sprint.id,
            name: sprint.name,
            projectId: sprint.project.id,
          },
        ]
      : []
  );

  return (
    <DashboardOverviewHome
      userId={dbUser.id}
      slides={slides}
      accessibleProjects={accessibleProjects}
      accessibleSprints={accessibleSprints}
      productivityBootstrap={productivityBootstrap}
      initialPreferences={prefsBootstrap.preferences}
      prefetchedChartSeries={prefetchedSeries}
    />
  );
}
