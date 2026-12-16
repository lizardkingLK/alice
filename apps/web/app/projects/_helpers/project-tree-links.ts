import {
  ALL_PROJECTS_PATH_SEGMENT,
  isAllProjectsPathSegment,
  normalizeProjectKey,
  looksLikeProjectKey,
  projectShareHref,
} from '@/app/projects/_helpers/project-links';

function projectPathSegment(projectKeyOrId: string): string {
  if (isAllProjectsPathSegment(projectKeyOrId)) {
    return ALL_PROJECTS_PATH_SEGMENT;
  }
  if (looksLikeProjectKey(projectKeyOrId)) {
    return normalizeProjectKey(projectKeyOrId);
  }
  return projectKeyOrId.trim();
}

export type ProjectTreeArea =
  | 'details'
  | 'board'
  | 'backlog'
  | 'member'
  | 'work-items'
  | 'issues'
  | 'sprints';

/**
 * Canonical in-project path tree under `/projects/{KEY}/…`.
 * Prefer project KEY + entity slugs in the address bar.
 */
export function projectScopedHref(params: {
  projectKeyOrId: string;
  area?: ProjectTreeArea;
  sprintSlug?: string | null;
  workItemSlug?: string | null;
  /** Sprint summary report segment (kebab). */
  summaryReport?: boolean;
}): string {
  const root = `/projects/${projectPathSegment(params.projectKeyOrId)}`;
  const area = params.area ?? 'details';

  if (area === 'details') {
    return root;
  }

  if (area === 'board' || area === 'backlog' || area === 'member') {
    return `${root}/${area}`;
  }

  if (area === 'work-items') {
    if (params.sprintSlug && params.workItemSlug) {
      return `${root}/sprints/${params.sprintSlug}/work-items/${params.workItemSlug}`;
    }
    if (params.workItemSlug) {
      return `${root}/work-items/${params.workItemSlug}`;
    }
    return `${root}/work-items`;
  }

  if (area === 'issues') {
    return `${root}/issues`;
  }

  if (area === 'sprints') {
    if (params.sprintSlug && params.summaryReport) {
      return `${root}/sprints/${params.sprintSlug}/summary-report`;
    }
    if (params.sprintSlug) {
      return `${root}/sprints/${params.sprintSlug}`;
    }
    return `${root}/sprints`;
  }

  return root;
}

function projectWorkspaceRootSegment(projectKey?: string | null): string {
  const key = projectKey?.trim();
  if (!key || isAllProjectsPathSegment(key)) {
    return ALL_PROJECTS_PATH_SEGMENT;
  }
  return projectPathSegment(key);
}

function withSprintQuery(basePath: string, sprintSlug?: string | null): string {
  const slug = sprintSlug?.trim();
  if (!slug) {
    return basePath;
  }
  return `${basePath}?sprint=${encodeURIComponent(slug)}`;
}

/** Canonical project-rooted board URL (`/projects/{KEY|all}/board`). */
export function globalBoardHref(params?: {
  projectKey?: string | null;
  sprintSlug?: string | null;
}): string {
  const projectSeg = projectWorkspaceRootSegment(params?.projectKey);
  return withSprintQuery(`/projects/${projectSeg}/board`, params?.sprintSlug);
}

/** Canonical project-rooted backlog URL (`/projects/{KEY|all}/backlog`). */
export function globalBacklogHref(params?: {
  projectKey?: string | null;
}): string {
  const projectSeg = projectWorkspaceRootSegment(params?.projectKey);
  return `/projects/${projectSeg}/backlog`;
}

/** Canonical project-rooted My Work URL (`/projects/{KEY|all}/member`). */
export function globalMemberHref(params?: {
  projectKey?: string | null;
}): string {
  const projectSeg = projectWorkspaceRootSegment(params?.projectKey);
  return `/projects/${projectSeg}/member`;
}

/** Canonical project-rooted Work Items URL (`/projects/{KEY|all}/work-items`). */
export function globalWorkItemsHref(params?: {
  projectKey?: string | null;
  sprintSlug?: string | null;
}): string {
  const projectSeg = projectWorkspaceRootSegment(params?.projectKey);
  return withSprintQuery(
    `/projects/${projectSeg}/work-items`,
    params?.sprintSlug
  );
}

/** Canonical project-rooted Sprints URL (`/projects/{KEY|all}/sprints`). */
export function globalSprintsHref(params?: {
  projectKey?: string | null;
}): string {
  const projectSeg = projectWorkspaceRootSegment(params?.projectKey);
  return `/projects/${projectSeg}/sprints`;
}

/** Canonical project-rooted Issues URL (`/projects/{KEY|all}/issues`). */
export function globalIssuesHref(params?: {
  projectKey?: string | null;
}): string {
  const projectSeg = projectWorkspaceRootSegment(params?.projectKey);
  return `/projects/${projectSeg}/issues`;
}

/** @deprecated Prefer projectScopedHref — kept for gradual call-site migration. */
export function projectHubHref(projectKey: string): string {
  return projectShareHref(projectKey);
}
