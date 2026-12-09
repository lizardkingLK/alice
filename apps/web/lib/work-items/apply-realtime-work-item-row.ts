import {
  formatWorkItemKey,
  jiraIssueKeyFromPmExternal,
  withJiraIssueKeyDtoField,
} from '@repo/types';
import type { DbWorkItem } from '@/app/work-items/_services/work-items.reads.server';
import { isNewerUpdatedAt } from '@/app/board/_helpers/board-move-pending';

export type WorkItemRealtimeMergeFields =
  | 'status'
  | 'board_column_id'
  | 'due_date'
  | 'sprint_id'
  | 'updated_by'
  | 'state'
  | 'project_id'
  | 'work_item_number';

export type WorkItemProjectKeyResolver =
  | ReadonlyMap<string, string | null | undefined>
  // eslint-disable-next-line no-unused-vars -- callback type
  | ((projectId: string) => string | null | undefined);

function lookupProjectKey(
  resolver: WorkItemProjectKeyResolver | undefined,
  projectId: string | null | undefined
): string | null {
  if (!resolver || !projectId) {
    return null;
  }
  const value =
    typeof resolver === 'function'
      ? resolver(projectId)
      : resolver.get(projectId);
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

/**
 * Normalize a raw Supabase Realtime `work_items` row (INSERT or UPDATE) so
 * derived `work_item_key` and external `jira_issue_key` stay consistent with
 * server read paths.
 */
export function normalizeWorkItemRealtimeRow<
  T extends Partial<DbWorkItem> & { readonly id: string },
>(
  row: T,
  options?: {
    readonly projectKey?: string | null;
    readonly resolveProjectKey?: WorkItemProjectKeyResolver;
  }
): T & {
  work_item_key?: string | null;
  jira_issue_key?: string | null;
} {
  const projectKey =
    options?.projectKey ??
    row.project?.key ??
    lookupProjectKey(options?.resolveProjectKey, row.project_id);
  const derivedKey =
    typeof row.work_item_number === 'number'
      ? formatWorkItemKey(projectKey, row.work_item_number)
      : undefined;
  const workItemKey =
    row.work_item_key !== undefined ? row.work_item_key : derivedKey;

  const base =
    row.pm_external !== undefined ? withJiraIssueKeyDtoField(row) : { ...row };

  return {
    ...base,
    ...(workItemKey !== undefined ? { work_item_key: workItemKey } : {}),
  };
}

function resolveMergedJiraKey(
  current: DbWorkItem,
  row: Partial<DbWorkItem>
): string | null | undefined {
  if (row.pm_external !== undefined) {
    return jiraIssueKeyFromPmExternal(row.pm_external);
  }
  if (row.jira_issue_key !== undefined) {
    return row.jira_issue_key;
  }
  return current.jira_issue_key;
}

function resolveMergedWorkItemKey(params: {
  readonly current: DbWorkItem;
  readonly row: Partial<DbWorkItem>;
  readonly projectChanged: boolean;
  readonly numberChanged: boolean;
  readonly nextWorkItemNumber: number;
  readonly resolvedProjectKey: string | null;
}): string | null | undefined {
  const {
    current,
    row,
    projectChanged,
    numberChanged,
    nextWorkItemNumber,
    resolvedProjectKey,
  } = params;
  if (row.work_item_key !== undefined) {
    return row.work_item_key;
  }
  if (projectChanged || numberChanged) {
    return formatWorkItemKey(resolvedProjectKey, nextWorkItemNumber);
  }
  if (current.work_item_key == null && resolvedProjectKey) {
    return formatWorkItemKey(resolvedProjectKey, nextWorkItemNumber);
  }
  return current.work_item_key;
}

function applyRealtimeField(
  next: DbWorkItem,
  row: Partial<DbWorkItem>,
  field: WorkItemRealtimeMergeFields
): DbWorkItem {
  switch (field) {
    case 'status':
      return {
        ...next,
        status: (row.status as DbWorkItem['status']) ?? next.status,
      };
    case 'board_column_id':
      return { ...next, board_column_id: row.board_column_id ?? null };
    case 'due_date':
      return { ...next, due_date: row.due_date ?? null };
    case 'sprint_id':
      return { ...next, sprint_id: row.sprint_id ?? null };
    case 'updated_by':
      return { ...next, updated_by: row.updated_by ?? next.updated_by };
    case 'state':
      return { ...next, state: row.state ?? next.state };
    default:
      return next;
  }
}

/**
 * Merge a realtime / conflict wire row into local state. Keeps embeds when the
 * payload is a flat table row. Only copies keys listed in `fields` (plus
 * `updated_at`, `project_id`, `work_item_number`, and recomputed `work_item_key`
 * when a work item moves projects or its number changes).
 */
export function mergeWorkItemRealtimeRow(
  current: DbWorkItem,
  row: Partial<DbWorkItem> & { readonly id?: string },
  fields: readonly WorkItemRealtimeMergeFields[],
  options?: { readonly resolveProjectKey?: WorkItemProjectKeyResolver }
): DbWorkItem {
  const nextUpdatedAt =
    typeof row.updated_at === 'string' && row.updated_at.trim()
      ? row.updated_at
      : current.updated_at;

  const nextProjectId =
    typeof row.project_id === 'string' && row.project_id.trim()
      ? row.project_id
      : current.project_id;
  const projectChanged = nextProjectId !== current.project_id;

  const nextWorkItemNumber =
    typeof row.work_item_number === 'number'
      ? row.work_item_number
      : current.work_item_number;
  const numberChanged = nextWorkItemNumber !== current.work_item_number;

  const fallbackCurrentKey = projectChanged
    ? null
    : (current.project?.key ?? null);
  const resolvedProjectKey =
    row.project?.key ??
    lookupProjectKey(options?.resolveProjectKey, nextProjectId) ??
    fallbackCurrentKey;

  const nextWorkItemKey = resolveMergedWorkItemKey({
    current,
    row,
    projectChanged,
    numberChanged,
    nextWorkItemNumber,
    resolvedProjectKey,
  });
  const nextJiraIssueKey = resolveMergedJiraKey(current, row);

  let next: DbWorkItem = {
    ...current,
    project_id: nextProjectId,
    work_item_number: nextWorkItemNumber,
    ...(nextWorkItemKey !== undefined
      ? { work_item_key: nextWorkItemKey }
      : {}),
    ...(row.pm_external !== undefined ? { pm_external: row.pm_external } : {}),
    ...(nextJiraIssueKey !== undefined
      ? { jira_issue_key: nextJiraIssueKey }
      : {}),
    ...(projectChanged && row.project === undefined
      ? { project: undefined }
      : {}),
    updated_at: nextUpdatedAt,
    assignee: row.assignee ?? current.assignee,
    reporter: row.reporter ?? current.reporter,
  };

  for (const field of fields) {
    if (row[field] !== undefined) {
      next = applyRealtimeField(next, row, field);
    }
  }

  return next;
}

export type ApplyRealtimeWorkItemRowOptions = {
  /**
   * When true for a work-item id, skip applying this row (pending optimistic
   * flush owns local placement fields — same idea as comment reactions).
   */
  // eslint-disable-next-line no-unused-vars -- predicate
  isFlushPending?: (workItemId: string) => boolean;
  /**
   * Fields to keep from local state while merging a newer row (partial
   * preserve). Prefer `isFlushPending` for full DnD placement guards.
   */
  preserveFields?: readonly WorkItemRealtimeMergeFields[];
  /** Project key lookup used to recompute `work_item_key` on moves/updates. */
  resolveProjectKey?: WorkItemProjectKeyResolver;
};

/** Apply a newer realtime row into a list; returns null when unchanged. */
export function applyRealtimeWorkItemRow(
  items: readonly DbWorkItem[],
  row: Partial<DbWorkItem> & { id: string },
  fields: readonly WorkItemRealtimeMergeFields[],
  options: ApplyRealtimeWorkItemRowOptions = {}
): DbWorkItem[] | null {
  if (options.isFlushPending?.(row.id)) {
    return null;
  }
  const index = items.findIndex((item) => item.id === row.id);
  if (index < 0) {
    return null;
  }
  const current = items[index]!;
  if (!isNewerUpdatedAt(row.updated_at, current.updated_at)) {
    return null;
  }
  const preserve = options.preserveFields;
  const fieldsToApply =
    preserve && preserve.length > 0
      ? fields.filter((field) => !preserve.includes(field))
      : fields;
  if (fieldsToApply.length === 0) {
    return null;
  }
  const next = [...items];
  next[index] = mergeWorkItemRealtimeRow(current, row, fieldsToApply, {
    resolveProjectKey: options.resolveProjectKey,
  });
  return next;
}
