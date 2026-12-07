import {
  appendSearchParams,
  buildGlobalFilterHref,
  type GlobalFilterArea,
} from '@/app/board/_helpers/global-filter-href';
import {
  globalBacklogHref,
  globalBoardHref,
  globalMemberHref,
  globalWorkItemsHref,
  projectScopedHref,
} from '@/app/projects/_helpers/project-tree-links';
import { projectDetailHref } from '@/app/projects/_helpers/project-links';
import { GLOBAL_PROJECT_ALL } from '@/lib/projects/global-project-cookie';

/**
 * Feature flag gating the visible sidebar project switcher and global nav hrefs.
 * Enabled in Phase 6 after core routes, secondary pages, and Realtime hardening.
 */
export const ENABLE_SIDEBAR_PROJECT_SWITCHER = true;

/**
 * Query parameters that are project-specific or pagination-bound and must be
 * cleared when switching projects so stale filters do not leak across projects.
 */
const INCOMPATIBLE_PROJECT_QUERY_KEYS = new Set([
  'project',
  'sprint',
  'sprintId',
  'assignee',
  'workflow',
  'labels',
  'type',
  'status',
  'parent',
  'workItemId',
  'page',
]);

export type ProjectSwitchTarget = {
  readonly id: string;
  readonly key: string;
} | null;

export type ProjectSwitchNavigationResult =
  | { readonly action: 'navigate'; readonly href: string }
  | { readonly action: 'refresh' }
  | { readonly action: 'none' };

export type GlobalSidebarSelection = {
  readonly activeProjectId: string | null;
  readonly activeProjectKey: string | null;
  readonly savedProjectId: string | null;
  readonly savedProjectKey: string | null;
  readonly isExplicitRouteUnauthorized: boolean;
};

type SearchParamsInput =
  | URLSearchParams
  | string
  | { readonly toString: () => string }
  | null
  | undefined;

function toUrlSearchParams(searchParams?: SearchParamsInput): URLSearchParams {
  if (!searchParams) {
    return new URLSearchParams();
  }
  if (searchParams instanceof URLSearchParams) {
    return new URLSearchParams(searchParams.toString());
  }
  const raw =
    typeof searchParams === 'string' ? searchParams : searchParams.toString();
  return new URLSearchParams(raw.startsWith('?') ? raw.slice(1) : raw);
}

/**
 * Strip project-specific filters and pagination while preserving compatible
 * query parameters (`tab`, `view`, `search`, `limit`, `sort`, etc.).
 */
export function sanitizeProjectSwitchSearchParams(
  searchParams?: SearchParamsInput
): URLSearchParams {
  const next = toUrlSearchParams(searchParams);
  for (const key of INCOMPATIBLE_PROJECT_QUERY_KEYS) {
    next.delete(key);
  }
  return next;
}

function normalizePathname(pathname: string): string {
  const trimmed = pathname.trim();
  if (!trimmed || trimmed === '/') {
    return '/';
  }
  return trimmed.endsWith('/') ? trimmed.slice(0, -1) : trimmed;
}

function canonicalizeHrefForComparison(href: string): string {
  const [rawPath = '/', rawQuery = ''] = href.split('?');
  const path = normalizePathname(rawPath);
  if (!rawQuery) {
    return path;
  }
  const params = new URLSearchParams(rawQuery);
  const sorted = [...params.entries()].sort(([aKey, aVal], [bKey, bVal]) => {
    if (aKey !== bKey) {
      return aKey.localeCompare(bKey);
    }
    return aVal.localeCompare(bVal);
  });
  const normalizedParams = new URLSearchParams(sorted);
  const serialized = normalizedParams.toString();
  return serialized ? `${path}?${serialized}` : path;
}

function withExplicitAllQuery(params: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams(params.toString());
  next.set('project', GLOBAL_PROJECT_ALL);
  return next;
}

function buildAreaSwitchHref(
  area: GlobalFilterArea,
  target: ProjectSwitchTarget,
  sanitized: URLSearchParams
): string {
  if (!target) {
    return buildGlobalFilterHref({
      area,
      projectKey: null,
      searchParams: sanitized,
    })
      .split('?')[0]!
      .concat(`?${withExplicitAllQuery(sanitized).toString()}`);
  }

  return buildGlobalFilterHref({
    area,
    projectKey: target.key,
    searchParams: sanitized,
  });
}

function resolveProjectWorkspaceHref(
  segments: readonly string[],
  target: ProjectSwitchTarget,
  sanitized: URLSearchParams
): string {
  // segments[0] === 'projects', segments[1] === [id]
  const subArea = segments[2] ?? null;

  if (subArea === 'board' || subArea === 'backlog' || subArea === 'member') {
    if (!target) {
      return buildAreaSwitchHref(subArea, null, sanitized);
    }
    return appendSearchParams(
      projectScopedHref({ projectKeyOrId: target.key, area: subArea }),
      sanitized
    );
  }

  // `/projects/[id]/work-items` or `/projects/[id]/work-items/[slug]`
  if (subArea === 'work-items') {
    if (!target) {
      return buildAreaSwitchHref('work-items', null, sanitized);
    }
    const nextParams = new URLSearchParams(sanitized.toString());
    nextParams.set('tab', 'work-items');
    return appendSearchParams(projectDetailHref(target.key), nextParams);
  }

  // `/projects/[id]/sprints`, `/projects/[id]/sprints/[slug]/summary-report`,
  // `/projects/[id]/sprints/[slug]/work-items/[slug]`
  if (subArea === 'sprints') {
    const isWorkItemDetail = segments[4] === 'work-items';
    if (isWorkItemDetail) {
      if (!target) {
        return buildAreaSwitchHref('work-items', null, sanitized);
      }
      const nextParams = new URLSearchParams(sanitized.toString());
      nextParams.set('tab', 'work-items');
      return appendSearchParams(projectDetailHref(target.key), nextParams);
    }

    if (!target) {
      return appendSearchParams('/sprints', sanitized);
    }
    const nextParams = new URLSearchParams(sanitized.toString());
    nextParams.set('tab', 'sprints');
    return appendSearchParams(projectDetailHref(target.key), nextParams);
  }

  // `/projects/[id]` hub
  if (!target) {
    return '/projects';
  }
  return appendSearchParams(projectDetailHref(target.key), sanitized);
}

/**
 * Compute the safe navigation transition when the user switches the global
 * project from `pathname` + `searchParams` to `target` (`null` = All Projects).
 *
 * - Uses existing canonical URL builders.
 * - Clears incompatible project-specific filters and path resource IDs.
 * - Marks explicit All Projects on workspace routes with `?project=all` so
 *   legacy client defaults never restore the previous project.
 * - Returns `{ action: 'none' }` when the target href matches the current URL.
 */
export function resolveProjectSwitchNavigation(options: {
  readonly pathname: string;
  readonly searchParams?: SearchParamsInput;
  readonly target: ProjectSwitchTarget;
}): ProjectSwitchNavigationResult {
  const pathname = normalizePathname(options.pathname);
  const currentParams = toUrlSearchParams(options.searchParams);
  const currentHref = appendSearchParams(pathname, currentParams);
  const sanitized = sanitizeProjectSwitchSearchParams(currentParams);
  const { target } = options;

  let nextHref: string | null = null;

  if (pathname === '/board' || pathname.startsWith('/board/')) {
    nextHref = buildAreaSwitchHref('board', target, sanitized);
  } else if (pathname === '/backlog' || pathname.startsWith('/backlog/')) {
    nextHref = buildAreaSwitchHref('backlog', target, sanitized);
  } else if (pathname === '/member' || pathname.startsWith('/member/')) {
    nextHref = buildAreaSwitchHref('member', target, sanitized);
  } else if (
    pathname === '/work-items' ||
    pathname.startsWith('/work-items/')
  ) {
    // Both list routes and `/work-items/[id]` detail routes land on canonical list.
    nextHref = buildAreaSwitchHref('work-items', target, sanitized);
  } else if (pathname === '/sprints' || pathname.startsWith('/sprints/')) {
    const nextParams = new URLSearchParams(sanitized.toString());
    if (target) {
      nextParams.set('project', target.id);
    }
    nextHref = appendSearchParams('/sprints', nextParams);
  } else if (pathname.startsWith('/projects/')) {
    const segments = pathname.split('/').filter(Boolean);
    nextHref = resolveProjectWorkspaceHref(segments, target, sanitized);
  } else if (
    pathname === '/dashboard' ||
    pathname === '/reports' ||
    pathname === '/charts' ||
    pathname.startsWith('/charts/')
  ) {
    return { action: 'refresh' };
  } else {
    return { action: 'none' };
  }

  if (
    canonicalizeHrefForComparison(nextHref) ===
    canonicalizeHrefForComparison(currentHref)
  ) {
    return { action: 'none' };
  }

  return { action: 'navigate', href: nextHref };
}

const GLOBAL_NAV_AREA_BUILDERS: Readonly<
  Record<
    string,
    // eslint-disable-next-line no-unused-vars -- builder callback signature
    (key: string) => string
  >
> = {
  '/board': (projectKey) => globalBoardHref({ projectKey }),
  '/backlog': (projectKey) => globalBacklogHref({ projectKey }),
  '/work-items': (projectKey) => globalWorkItemsHref({ projectKey }),
  '/member': (projectKey) => globalMemberHref({ projectKey }),
};

/**
 * Build a global-selection-aware sidebar navigation href for `basePath`.
 *
 * - Uses effective selection on authorized routes so deep links stay consistent.
 * - Falls back to validated saved preference when on an unauthorized route.
 * - Attaches `?project=all` on workspace routes when All Projects is selected
 *   so legacy client defaults do not restore an old project.
 */
export function resolveGlobalSidebarNavHref(
  basePath: string,
  selection: GlobalSidebarSelection
): string {
  const projectId = selection.isExplicitRouteUnauthorized
    ? selection.savedProjectId
    : selection.activeProjectId;
  const projectKey = selection.isExplicitRouteUnauthorized
    ? selection.savedProjectKey
    : selection.activeProjectKey;

  const areaBuilder = GLOBAL_NAV_AREA_BUILDERS[basePath];
  if (areaBuilder) {
    return projectKey
      ? areaBuilder(projectKey)
      : `${basePath}?project=${GLOBAL_PROJECT_ALL}`;
  }

  if (basePath === '/sprints') {
    return projectId ? `/sprints?project=${projectId}` : '/sprints';
  }

  return basePath;
}
