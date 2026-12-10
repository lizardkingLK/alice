import type { ReactNode } from 'react';
import { cookies } from 'next/headers';
import { DashboardShell } from '@/app/dashboard/_components/dashboard-shell';
import { ProjectDetailsSidebar } from '@/app/projects/_components/project-details/project-details-sidebar';
import { UnauthorizedProjectRouteShell } from '@/app/projects/_components/unauthorized-project-route-shell';
import { buildProjectBreadcrumbOverrides } from '@/app/projects/_helpers/project-links';
import {
  PROJECT_DETAILS_SIDEBAR_COOKIE_NAME,
  parseProjectDetailsSidebarOpenCookie,
} from '@/app/projects/_helpers/project-details-sidebar-storage';
import { resolveProjectPathParam } from '@/app/projects/_helpers/resolve-project-path';
import { getDbUser } from '@/lib/auth';
import { isAppRole, isManagerOrAdmin } from '@/lib/rbac/roles';

export default async function ProjectDetailsLayout({
  children,
  params,
}: Readonly<{
  children: ReactNode;
  params: Promise<{ id: string }>;
}>) {
  const { id: rawParam } = await params;
  const [resolved, dbUser, cookieStore] = await Promise.all([
    resolveProjectPathParam({
      rawParam,
      area: 'details',
    }),
    getDbUser(),
    cookies(),
  ]);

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
  const sidebarOpen = parseProjectDetailsSidebarOpenCookie(
    cookieStore.get(PROJECT_DETAILS_SIDEBAR_COOKIE_NAME)?.value
  );
  const appRole = isAppRole(dbUser?.role) ? dbUser.role : null;
  const canEditProject = isManagerOrAdmin(appRole);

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
      <div className="flex h-full min-h-0 flex-1 flex-col md:flex-row">
        <ProjectDetailsSidebar
          project={project}
          canEditProject={canEditProject}
          currentUserId={dbUser?.id ?? ''}
          initialSidebarOpen={sidebarOpen}
          useDetailsLayout
        />
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {children}
        </div>
      </div>
    </DashboardShell>
  );
}
