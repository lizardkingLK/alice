import { apiFetch } from '@/lib/api/api-fetch.reads.use.server';
import { mapIssueApiRow } from '@/app/issues/_helpers/map-issue-api-row';
import type {
  IssueListItem,
  ListIssuesFilters,
  PaginatedIssues,
} from '@/app/issues/_types/issues.types';

export { mapIssueApiRow } from '@/app/issues/_helpers/map-issue-api-row';

export function buildIssuesListSearchParams(input: {
  page: number;
  limit: number;
  filters?: ListIssuesFilters;
}): URLSearchParams {
  const params = new URLSearchParams();
  params.set('page', String(input.page));
  params.set('limit', String(input.limit));

  const filters = input.filters;
  if (!filters) {
    return params;
  }

  if (filters.projectId) {
    params.set('projectId', filters.projectId);
  }
  if (filters.state) {
    params.set('state', filters.state);
  }
  const search = filters.search?.trim();
  if (search) {
    params.set('search', search);
  }
  const label = filters.label?.trim();
  if (label) {
    params.set('label', label);
  }
  const assignee = filters.assignee?.trim();
  if (assignee) {
    params.set('assignee', assignee);
  }

  return params;
}

type IssuesListApiResponse = {
  data: Record<string, unknown>[];
  totalCount: number;
  page: number;
  limit: number;
  totalPages: number;
};

export async function listIssuesPaginatedFromApi(
  page: number,
  limit: number,
  filters?: ListIssuesFilters
): Promise<PaginatedIssues> {
  const params = buildIssuesListSearchParams({ page, limit, filters });
  const response = await apiFetch<IssuesListApiResponse>(
    `/api/issues?${params.toString()}`
  );

  return {
    data: (response.data ?? []).map((row) => mapIssueApiRow(row)),
    totalCount: response.totalCount,
    page: response.page,
    limit: response.limit,
    totalPages: response.totalPages,
  };
}

export async function getIssueByIdFromApi(
  issueId: string
): Promise<IssueListItem | null> {
  try {
    const response = await apiFetch<{ data: Record<string, unknown> }>(
      `/api/issues/${issueId}`
    );
    if (!response.data) {
      return null;
    }
    return mapIssueApiRow(response.data);
  } catch {
    return null;
  }
}
