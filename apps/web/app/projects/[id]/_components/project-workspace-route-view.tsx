import { Suspense, type ReactNode } from 'react';
import { DashboardShell } from '@/app/dashboard/_components/dashboard-shell';
import { UnauthorizedProjectRouteShell } from '@/app/projects/_components/unauthorized-project-route-shell';
import {
  ALL_PROJECTS_PATH_SEGMENT,
  buildAllProjectsWorkspaceBreadcrumbOverrides,
  buildProjectBreadcrumbOverrides,
} from '@/app/projects/_helpers/project-links';
import { projectScopedHref } from '@/app/projects/_helpers/project-tree-links';
import {
  resolveProjectWorkspacePathParam,
  resolveSprintQueryForProject,
  type ProjectWorkspaceArea,
} from '@/app/projects/_helpers/resolve-project-path';
import type { Project } from '@/app/projects/_services/projects.reads.server';
import type { RawSearchParams } from '@/lib/search-params';

export async function renderProjectWorkspaceRoute(options: {
  readonly rawParam: string;
  readonly area: ProjectWorkspaceArea;
  readonly areaLabel: string;
  readonly description: string;
  readonly allDescription?: string;
  readonly contentScrollable?: boolean;
  readonly searchParams: RawSearchParams;
  readonly resolveSprintQuery?: boolean;
  readonly fallback: ReactNode;
  readonly renderAll: (
    // eslint-disable-next-line no-unused-vars -- render callback signature
    injectedSearchParams: Promise<RawSearchParams>
  ) => ReactNode;
  readonly renderProject: (
    // eslint-disable-next-line no-unused-vars -- render callback signature
    ctx: {
      readonly project: Project;
      readonly projectKey: string;
      readonly injectedSearchParams: Promise<RawSearchParams>;
    }
  ) => ReactNode;
}) {
  const {
    rawParam,
    area,
    areaLabel,
    description,
    allDescription,
    contentScrollable,
    searchParams,
    resolveSprintQuery = false,
    fallback,
    renderAll,
    renderProject,
  } = options;

  const resolved = await resolveProjectWorkspacePathParam({
    rawParam,
    area,
    searchParams,
  });

  if (resolved.kind === 'unauthorized') {
    return (
      <UnauthorizedProjectRouteShell
        description={description}
        parentLabel="Projects"
        parentHref="/projects"
      />
    );
  }

  if (resolved.kind === 'all') {
    const allHref = projectScopedHref({
      projectKeyOrId: ALL_PROJECTS_PATH_SEGMENT,
      area,
    });
    const injectedSearchParams = Promise.resolve({
      ...searchParams,
      project: ALL_PROJECTS_PATH_SEGMENT,
    });

    return (
      <DashboardShell
        description={allDescription ?? description}
        breadcrumbOverrides={buildAllProjectsWorkspaceBreadcrumbOverrides(
          areaLabel,
          allHref
        )}
        breadcrumbAsTrail
        contentScrollable={contentScrollable}
        explicitProjectScope={{ kind: 'all' }}
      >
        <Suspense fallback={fallback}>
          {renderAll(injectedSearchParams)}
        </Suspense>
      </DashboardShell>
    );
  }

  const { project, projectKey } = resolved;
  const scopedParams = resolveSprintQuery
    ? await resolveSprintQueryForProject(project.id, searchParams)
    : searchParams;
  const injectedSearchParams = Promise.resolve({
    ...scopedParams,
    project: project.id,
  });

  return (
    <DashboardShell
      description={description}
      breadcrumbOverrides={[
        ...buildProjectBreadcrumbOverrides(project.key, project.name),
        {
          label: areaLabel,
          url: projectScopedHref({ projectKeyOrId: projectKey, area }),
        },
      ]}
      breadcrumbAsTrail
      contentScrollable={contentScrollable}
      favoriteLabel={`${project.name} ${areaLabel}`}
      projectId={project.id}
      unauthorizedProjectFallback={{
        projectName: project.name,
        projectKey: project.key,
      }}
    >
      <Suspense fallback={fallback}>
        {renderProject({ project, projectKey, injectedSearchParams })}
      </Suspense>
    </DashboardShell>
  );
}
