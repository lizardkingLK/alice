import {
  globalBacklogHref,
  globalBoardHref,
  globalIssuesHref,
  globalMemberHref,
  globalSprintsHref,
  globalWorkItemsHref,
} from '@/app/projects/_helpers/project-tree-links';
import { ALL_PROJECTS_ID } from '@/app/board/_helpers/board-defaults-storage';

export type GlobalFilterArea =
  'board' | 'backlog' | 'member' | 'work-items' | 'issues' | 'sprints';

const STRIP_KEYS = new Set(['project', 'sprint']);

/** Drop entity filter keys that are replaced by canonical path/query state. */
export function stripEntityFilterParams(
  params: URLSearchParams
): URLSearchParams {
  const next = new URLSearchParams(params.toString());
  for (const key of STRIP_KEYS) {
    next.delete(key);
  }
  return next;
}

export function appendSearchParams(
  href: string,
  params: URLSearchParams
): string {
  const serialized = params.toString();
  if (!serialized) {
    return href;
  }
  const separator = href.includes('?') ? '&' : '?';
  return `${href}${separator}${serialized}`;
}

/**
 * Canonical project-rooted workspace URL: `/projects/{KEY|all}/{area}` with
 * filters (including optional `sprint`) kept in query parameters.
 */
export function buildGlobalFilterHref(options: {
  readonly area: GlobalFilterArea;
  readonly projectKey?: string | null;
  readonly sprintSlug?: string | null;
  readonly searchParams?: URLSearchParams;
  /** Kept for caller compatibility; `/projects/all/<area>` is already explicit. */
  readonly preserveExplicitAll?: boolean;
  /** Keep a sprint id in query state when no sprint slug is provided. */
  readonly unscopedSprintId?: string | null;
}): string {
  const rest = options.searchParams
    ? stripEntityFilterParams(options.searchParams)
    : new URLSearchParams();

  const key = options.projectKey?.trim();
  const resolvedProjectKey = !key || key === ALL_PROJECTS_ID ? null : key;

  const unscopedSprint =
    options.unscopedSprintId && options.unscopedSprintId !== ALL_PROJECTS_ID
      ? options.unscopedSprintId.trim()
      : null;
  const sprintSlug = options.sprintSlug?.trim() || null;
  const sprintValue = resolvedProjectKey
    ? (sprintSlug ?? unscopedSprint)
    : (unscopedSprint ?? sprintSlug);

  if (
    sprintValue &&
    (options.area === 'board' || options.area === 'work-items')
  ) {
    rest.set('sprint', sprintValue);
  }

  if (options.area === 'board') {
    return appendSearchParams(
      globalBoardHref({ projectKey: resolvedProjectKey }),
      rest
    );
  }

  if (options.area === 'work-items') {
    return appendSearchParams(
      globalWorkItemsHref({ projectKey: resolvedProjectKey }),
      rest
    );
  }

  if (options.area === 'backlog') {
    return appendSearchParams(
      globalBacklogHref({ projectKey: resolvedProjectKey }),
      rest
    );
  }

  if (options.area === 'sprints') {
    return appendSearchParams(
      globalSprintsHref({ projectKey: resolvedProjectKey }),
      rest
    );
  }

  if (options.area === 'issues') {
    return appendSearchParams(
      globalIssuesHref({ projectKey: resolvedProjectKey }),
      rest
    );
  }

  return appendSearchParams(
    globalMemberHref({ projectKey: resolvedProjectKey }),
    rest
  );
}

export function projectKeyForId(
  projects: readonly { readonly id: string; readonly key?: string | null }[],
  projectId: string | null | undefined
): string | null {
  if (!projectId || projectId === ALL_PROJECTS_ID) {
    return null;
  }
  const match = projects.find((project) => project.id === projectId);
  return match?.key?.trim() || null;
}

export function sprintSlugForId(
  sprints: readonly {
    readonly id: string;
    readonly slug?: string | null;
  }[],
  sprintId: string | null | undefined
): string | null {
  if (!sprintId || sprintId === ALL_PROJECTS_ID) {
    return null;
  }
  const match = sprints.find((sprint) => sprint.id === sprintId);
  return match?.slug?.trim() || null;
}
