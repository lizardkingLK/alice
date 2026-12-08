import { notFound, redirect } from 'next/navigation';
import { getDbUser } from '@/lib/auth';
import { listAccessibleProjectIds } from '@/lib/projects/project-workspace-access';
import {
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
import { safeServerFetch } from '@/lib/safe-server-fetch';
import type { RawSearchParams } from '@/lib/search-params';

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

/**
 * Resolve `/projects/[id]/…` param to a project row. UUID / non-canonical KEY
 * redirect to the KEY form under the same nested area.
 */
export async function resolveProjectPathParam(params: {
  rawParam: string;
  area: 'details' | 'board' | 'backlog' | 'member' | 'work-items' | 'sprints';
  searchParams?: RawSearchParams;
  sprintSlug?: string | null;
  workItemSlug?: string | null;
  summaryReport?: boolean;
}): Promise<ResolvedProjectPath> {
  const {
    rawParam,
    area,
    searchParams,
    sprintSlug,
    workItemSlug,
    summaryReport,
  } = params;

  const redirectToCanonical = (key: string): never => {
    const href = projectScopedHref({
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
