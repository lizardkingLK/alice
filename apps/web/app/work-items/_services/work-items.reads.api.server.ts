import {
  formatWorkItemKey,
  serializeWorkItemLabelsFilter,
  toDateOnly,
  withJiraIssueKeyDtoField,
} from '@repo/types';
import { ApiError } from '@/lib/api/api-fetch.helper';
import { apiFetch } from '@/lib/api/api-fetch.reads.use.server';
import { asIso } from '@/lib/api/wire-date';
import type {
  DbWorkItem,
  GetWorkItemsPaginatedResponse,
  WorkItemListFilters,
} from '@/app/work-items/_types/work-items.reads.types';

function asDueDate(value: unknown): string | null {
  if (value == null || value === '') {
    return null;
  }
  return toDateOnly(asIso(value));
}

/** Align Express JSON (ISO dates) with the v1 `WorkItemReadRow` wire shape. */
export function mapWorkItemApiRow(row: Record<string, unknown>): DbWorkItem {
  const project =
    row.project && typeof row.project === 'object'
      ? (row.project as { key?: string | null })
      : null;
  const workItemNumber =
    typeof row.work_item_number === 'number' ? row.work_item_number : undefined;
  const workItemKey =
    typeof row.work_item_key === 'string' || row.work_item_key === null
      ? row.work_item_key
      : formatWorkItemKey(project?.key, workItemNumber);

  const normalized: Record<string, unknown> = {
    ...row,
    ...(workItemKey !== undefined ? { work_item_key: workItemKey } : {}),
    due_date: asDueDate(row.due_date),
    done_at: row.done_at == null ? null : asIso(row.done_at),
    created_at: asIso(row.created_at),
    updated_at: asIso(row.updated_at),
  };

  return withJiraIssueKeyDtoField(normalized) as unknown as DbWorkItem;
}

function setNullableId(
  params: URLSearchParams,
  key: string,
  value: string | null | undefined
): void {
  if (value === null) {
    params.set(key, 'null');
    return;
  }
  if (value) {
    params.set(key, value);
  }
}

/** Query string for `GET /api/work-items` (matches `listWorkItemsQuerySchema`). */
export function buildWorkItemsListSearchParams(input: {
  page: number;
  limit: number;
  search?: string;
  filters?: WorkItemListFilters;
}): URLSearchParams {
  const params = new URLSearchParams();
  params.set('page', String(input.page));
  params.set('limit', String(input.limit));

  const search = input.search?.trim();
  if (search) {
    params.set('search', search);
  }

  const filters = input.filters;
  if (!filters) {
    params.set('recordStatus', 'active');
    return params;
  }

  if (filters.projectId) {
    params.set('projectId', filters.projectId);
  }
  setNullableId(params, 'sprintId', filters.sprintId);
  setNullableId(params, 'parentId', filters.parentId);
  if (filters.type) {
    params.set('type', filters.type);
  }
  if (filters.assigneeId) {
    params.set('assigneeId', filters.assigneeId);
  }
  if (filters.labels?.length) {
    const labels = serializeWorkItemLabelsFilter(filters.labels);
    if (labels) {
      params.set('labels', labels);
    }
  }
  params.set('recordStatus', filters.recordStatus ?? 'active');

  if (filters.dueDate === 'null' || filters.dueDate === 'not_null') {
    params.set('dueDate', filters.dueDate);
  } else if (filters.dueDate && typeof filters.dueDate === 'object') {
    params.set('dueDateFrom', filters.dueDate.from);
    params.set('dueDateTo', filters.dueDate.to);
  }

  if (filters.excludeStatuses?.length) {
    params.set('excludeStatuses', filters.excludeStatuses.join(','));
  }

  return params;
}

/**
 * Optional RSC read path via Express GET (`DATA_READS_VIA_API` toggle).
 */
export async function listWorkItemsPaginatedFromApi(
  page: number,
  limit: number,
  search?: string,
  filters?: WorkItemListFilters
): Promise<GetWorkItemsPaginatedResponse> {
  const params = buildWorkItemsListSearchParams({
    page,
    limit,
    search,
    filters,
  });
  const result = await apiFetch<GetWorkItemsPaginatedResponse>(
    `/api/work-items?${params.toString()}`
  );

  return {
    ...result,
    workItems: result.workItems.map((row) =>
      mapWorkItemApiRow(row as unknown as Record<string, unknown>)
    ),
  };
}

export async function getWorkItemFromApi(
  workItemId: string
): Promise<DbWorkItem | null> {
  try {
    const result = await apiFetch<{ data: Record<string, unknown> | null }>(
      `/api/work-items/${workItemId}`
    );
    if (!result.data) {
      return null;
    }
    return mapWorkItemApiRow(result.data);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return null;
    }
    throw error;
  }
}
