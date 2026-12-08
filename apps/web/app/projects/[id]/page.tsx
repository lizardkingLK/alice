import { Suspense } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { DashboardShell } from '@/app/dashboard/_components/dashboard-shell';
import { ProjectDetailsData } from '@/app/projects/[id]/_components/project-details-data';
import { ProjectDetailsSkeleton } from '@/app/projects/[id]/_components/project-details-skeleton';
import { UnauthorizedProjectRouteShell } from '@/app/projects/_components/unauthorized-project-route-shell';
import {
  buildProjectBreadcrumbOverrides,
  withProjectSearchParams,
} from '@/app/projects/_helpers/project-links';
import { projectScopedHref } from '@/app/projects/_helpers/project-tree-links';
import {
  PROJECT_DETAILS_SIDEBAR_COOKIE_NAME,
  parseProjectDetailsSidebarOpenCookie,
} from '@/app/projects/_helpers/project-details-sidebar-storage';
import { resolveProjectPathParam } from '@/app/projects/_helpers/resolve-project-path';
import type { RawSearchParams } from '@/lib/search-params';

export default async function ProjectDetailsPage({
  params,
  searchParams,
}: Readonly<{
  params: Promise<{ id: string }>;
  searchParams: Promise<RawSearchParams>;
}>) {
  const { id: rawParam } = await params;
  const resolvedSearchParams = await searchParams;

  // Enforce authorization before canonical UUID/key redirects or metadata exposure.
  const resolved = await resolveProjectPathParam({
    rawParam,
    area: 'details',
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

  const { project, projectKey } = resolved;

  // Legacy `?tab=` bookmarks for Board/Backlog/My Work (those surfaces live
  // outside the project shell). Work Items + Sprints stay as in-shell tabs.
  const legacyTreeTab = resolvedSearchParams.tab;
  if (legacyTreeTab === 'backlog' || legacyTreeTab === 'member') {
    const rest: RawSearchParams = { ...resolvedSearchParams };
    delete rest.tab;
    redirect(
      withProjectSearchParams(
        projectScopedHref({
          projectKeyOrId: projectKey,
          area: legacyTreeTab,
        }),
        rest
      )
    );
  }

  const cookieStore = await cookies();
  const sidebarOpen = parseProjectDetailsSidebarOpenCookie(
    cookieStore.get(PROJECT_DETAILS_SIDEBAR_COOKIE_NAME)?.value
  );

  return (
    <DashboardShell
      description="Workspace configurations for this project"
      contentScrollable={false}
      contentClassName="flex min-h-0 flex-1 flex-col overflow-hidden p-0"
      breadcrumbOverrides={buildProjectBreadcrumbOverrides(
        project.key,
        project.name
      )}
      favoriteLabel={project.name}
      projectId={project.id}
    >
      <Suspense fallback={<ProjectDetailsSkeleton sidebarOpen={sidebarOpen} />}>
        <ProjectDetailsData
          projectId={project.id}
          project={project}
          searchParams={searchParams}
        />
      </Suspense>
    </DashboardShell>
  );
}
