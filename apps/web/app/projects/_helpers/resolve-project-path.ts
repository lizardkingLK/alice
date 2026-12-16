import { notFound, redirect } from 'next/navigation';
import { isUuidSegment } from '@/app/_shared/utility';
import { getDbUser } from '@/lib/auth';
import { listAccessibleProjectIds } from '@/lib/projects/project-workspace-access';
import {
  ALL_PROJECTS_PATH_SEGMENT,
  isAllProjectsPathSegment,
  isProjectUuid,
  looksLikeProjectKey,
  normalizeProjectKey,
  projectDetailHref,
  withProjectSearchParams,
} from '@/app/projects/_helpers/project-links';
import { projectScopedHref } from '@/app/projects/_helpers/project-tree-links';
import {
  getProject,
  getProjectIdByKey,
  type Project,
} from '@/app/projects/_services/projects.reads.server';
import { getSprintByProjectSlug } from '@/app/sprints/_services/sprints.reads.server';
import { safeServerFetch } from '@/lib/safe-server-fetch';
import type { ProjectDetailsTab, RawSearchParams } from '@/lib/search-params';

export type ResolvedProjectPath =
  | {
      readonly authorized: true;
      readonly project: Project;
      readonly projectKey: string;
    }
  | {
      readonly authorized: false;
      readonly project: null;
      readonly projectKey: null;
    };

export type ResolvedProjectWorkspacePath =
  | { readonly kind: 'all' }
  | {
      readonly kind: 'project';
      readonly project: Project;
      readonly projectKey: string;
    }
  | { readonly kind: 'unauthorized' };

export type ProjectWorkspaceArea =
  'board' | 'backlog' | 'member' | 'work-items' | 'issues' | 'sprints';

/**
 * Resolve `/projects/[id]/<workspace-area>` supporting both concrete projects
 * and the All-Projects wildcard (`/projects/all/<area>`).
 */
export async function resolveProjectWorkspacePathParam(params: {
  rawParam: string;
  area: ProjectWorkspaceArea;
  searchParams?: RawSearchParams;
}): Promise<ResolvedProjectWorkspacePath> {
  const { rawParam, area, searchParams } = params;

  if (isAllProjectsPathSegment(rawParam)) {
    if (rawParam !== ALL_PROJECTS_PATH_SEGMENT) {
      const canonicalHref = projectScopedHref({
        projectKeyOrId: ALL_PROJECTS_PATH_SEGMENT,
        area,
      });
      redirect(withProjectSearchParams(canonicalHref, searchParams));
    }
    return { kind: 'all' };
  }

  const resolved = await resolveProjectPathParam({
    rawParam,
    area,
    searchParams,
  });
  if (!resolved.authorized) {
    return { kind: 'unauthorized' };
  }
  return {
    kind: 'project',
    project: resolved.project,
    projectKey: resolved.projectKey,
  };
}

/**
 * Resolve an optional `?sprint=<uuid-or-slug>` query param so workspace pages
 * under `/projects/[id]/board` and `/projects/[id]/work-items` accept both
 * sprint UUIDs and human-readable slugs.
 */
export async function resolveSprintQueryForProject(
  projectId: string,
  searchParams: RawSearchParams
): Promise<RawSearchParams> {
  const rawSprint = Array.isArray(searchParams.sprint)
    ? searchParams.sprint[0]
    : searchParams.sprint;
  const trimmed = typeof rawSprint === 'string' ? rawSprint.trim() : '';

  if (
    !trimmed ||
    trimmed === ALL_PROJECTS_PATH_SEGMENT ||
    isUuidSegment(trimmed)
  ) {
    return searchParams;
  }

  const sprint = await safeServerFetch(
    getSprintByProjectSlug(projectId, trimmed),
    null,
    'resolve sprint slug query for project workspace'
  );
  if (!sprint) {
    return searchParams;
  }

  return {
    ...searchParams,
    sprint: sprint.id,
  };
}

/**
 * Resolve `/projects/[id]/…` param to a project row. UUID / non-canonical KEY
 * redirect to the KEY form under the same nested area.
 */
export async function resolveProjectPathParam(params: {
  rawParam: string;
  area:
    | 'details'
    | 'board'
    | 'backlog'
    | 'member'
    | 'work-items'
    | 'issues'
    | 'sprints';
  searchParams?: RawSearchParams;
  sprintSlug?: string | null;
  workItemSlug?: string | null;
  summaryReport?: boolean;
  detailsTab?: ProjectDetailsTab;
}): Promise<ResolvedProjectPath> {
  const {
    rawParam,
    area,
    searchParams,
    sprintSlug,
    workItemSlug,
    summaryReport,
    detailsTab,
  } = params;

  const redirectToCanonical = (key: string): never => {
    const href =
      area === 'details' && detailsTab && detailsTab !== 'details'
        ? projectDetailHref(key, detailsTab)
        : projectScopedHref({
            projectKeyOrId: key,
            area,
            sprintSlug,
            workItemSlug,
            summaryReport,
          });
    redirect(withProjectSearchParams(href, searchParams));
  };

  const dbUser = await getDbUser();
  const accessibleIds = dbUser ? await listAccessibleProjectIds(dbUser.id) : [];

  if (isProjectUuid(rawParam)) {
    if (!accessibleIds.includes(rawParam)) {
      return { authorized: false, project: null, projectKey: null };
    }
    const projectById = await safeServerFetch(
      getProject(rawParam),
      null,
      'load project for nested key redirect'
    );
    if (!projectById) {
      notFound();
    }
    redirectToCanonical(projectById.key);
  }

  if (!looksLikeProjectKey(rawParam)) {
    notFound();
  }

  const canonicalKey = normalizeProjectKey(rawParam);
  const projectId = await safeServerFetch(
    getProjectIdByKey(canonicalKey),
    null,
    'resolve nested project id from key'
  );
  if (!projectId || !accessibleIds.includes(projectId)) {
    return { authorized: false, project: null, projectKey: null };
  }

  if (rawParam !== canonicalKey) {
    redirectToCanonical(canonicalKey);
  }

  const project = await safeServerFetch(
    getProject(projectId),
    null,
    'load nested project'
  );
  if (!project) {
    notFound();
  }

  return { authorized: true, project, projectKey: canonicalKey };
}

/** Hub-only redirect helper (details area). */
export function projectDetailsCanonicalHref(
  key: string,
  searchParams?: RawSearchParams
): string {
  return withProjectSearchParams(projectDetailHref(key), searchParams);
}
