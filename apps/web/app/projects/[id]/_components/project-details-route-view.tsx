import { Suspense } from 'react';
import { cookies } from 'next/headers';
import { DashboardShell } from '@/app/dashboard/_components/dashboard-shell';
import { ProjectDetailsData } from '@/app/projects/[id]/_components/project-details-data';
import { ProjectDetailsSkeleton } from '@/app/projects/[id]/_components/project-details-skeleton';
import { UnauthorizedProjectRouteShell } from '@/app/projects/_components/unauthorized-project-route-shell';
import {
  PROJECT_DETAILS_TAB_LABELS,
  buildProjectDetailsTabBreadcrumbOverrides,
} from '@/app/projects/_helpers/project-links';
import {
  PROJECT_DETAILS_SIDEBAR_COOKIE_NAME,
  parseProjectDetailsSidebarOpenCookie,
} from '@/app/projects/_helpers/project-details-sidebar-storage';
import { resolveProjectPathParam } from '@/app/projects/_helpers/resolve-project-path';
import type { ProjectDetailsTab, RawSearchParams } from '@/lib/search-params';

export async function renderProjectDetailsRouteView({
  rawParam,
  tab = 'details',
  searchParams,
  resolvedSearchParams,
}: Readonly<{
  rawParam: string;
  tab?: ProjectDetailsTab;
  searchParams: Promise<RawSearchParams>;
  resolvedSearchParams: RawSearchParams;
}>) {
  const resolved = await resolveProjectPathParam({
    rawParam,
    area: 'details',
    detailsTab: tab,
    searchParams: resolvedSearchParams,
  });

  if (!resolved.authorized) {
    return (
      <UnauthorizedProjectRouteShell
        description="Workspace configurations for this project"
        parentLabel="Projects"
        parentHref="/projects"
      />
    );
  }

  const { project } = resolved;
  const cookieStore = await cookies();
  const sidebarOpen = parseProjectDetailsSidebarOpenCookie(
    cookieStore.get(PROJECT_DETAILS_SIDEBAR_COOKIE_NAME)?.value
  );

  const favoriteLabel =
    tab === 'details'
      ? project.name
      : `${project.name} · ${PROJECT_DETAILS_TAB_LABELS[tab]}`;

  return (
    <DashboardShell
      description="Workspace configurations for this project"
      contentScrollable={false}
      contentClassName="flex min-h-0 flex-1 flex-col overflow-hidden p-0"
      breadcrumbOverrides={buildProjectDetailsTabBreadcrumbOverrides(
        project.key,
        project.name,
        tab
      )}
      breadcrumbAsTrail
      favoriteLabel={favoriteLabel}
      projectId={project.id}
    >
      <Suspense fallback={<ProjectDetailsSkeleton sidebarOpen={sidebarOpen} />}>
        <ProjectDetailsData
          projectId={project.id}
          project={project}
          searchParams={searchParams}
          initialTab={tab}
        />
      </Suspense>
    </DashboardShell>
  );
}
