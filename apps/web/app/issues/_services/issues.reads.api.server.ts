import type { IssueState } from '@repo/types';
import { apiFetch } from '@/lib/api/api-fetch.reads.use.server';
import { asIso } from '@/lib/api/wire-date';
import type {
  IssueListItem,
  ListIssuesFilters,
  PaginatedIssues,
} from '@/app/issues/_types/issues.types';

function asNullableIso(value: unknown): string | null {
  if (value == null || value === '') {
    return null;
  }
  return asIso(value);
}

function mapLabel(raw: unknown): IssueListItem['labels'][number] | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const row = raw as Record<string, unknown>;
  if (typeof row.name !== 'string' || !row.name.trim()) {
    return null;
  }
  return {
    name: row.name,
    color: typeof row.color === 'string' ? row.color : undefined,
    description:
      typeof row.description === 'string' ? row.description : undefined,
  };
}

function mapAssignee(raw: unknown): IssueListItem['assignees'][number] | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const row = raw as Record<string, unknown>;
  if (typeof row.login !== 'string' || !row.login.trim()) {
    return null;
  }
  let avatarUrl: string | undefined;
  if (typeof row.avatarUrl === 'string') {
    avatarUrl = row.avatarUrl;
  } else if (typeof row.avatar_url === 'string') {
    avatarUrl = row.avatar_url;
  }

  return {
    login: row.login,
    avatarUrl,
  };
}

export function mapIssueApiRow(row: Record<string, unknown>): IssueListItem {
  const project =
    row.project && typeof row.project === 'object'
      ? (row.project as Record<string, unknown>)
      : null;

  const labels = Array.isArray(row.labels)
    ? row.labels.flatMap((label) => {
        const mapped = mapLabel(label);
        return mapped ? [mapped] : [];
      })
    : [];
  const assignees = Array.isArray(row.assignees)
    ? row.assignees.flatMap((assignee) => {
        const mapped = mapAssignee(assignee);
        return mapped ? [mapped] : [];
      })
    : [];

  return {
    id: String(row.id),
    project_id: String(row.project_id),
    work_item_id: row.work_item_id == null ? null : String(row.work_item_id),
    vendor: typeof row.vendor === 'string' ? row.vendor : 'github',
    repo_owner: String(row.repo_owner ?? ''),
    repo_name: String(row.repo_name ?? ''),
    issue_number: typeof row.issue_number === 'number' ? row.issue_number : 0,
    external_id: row.external_id == null ? null : String(row.external_id),
    title: String(row.title ?? ''),
    body: row.body == null ? null : String(row.body),
    state: row.state === 'closed' ? 'closed' : 'open',
    state_reason: row.state_reason == null ? null : String(row.state_reason),
    labels,
    assignees,
    author_login: row.author_login == null ? null : String(row.author_login),
    html_url: String(row.html_url ?? ''),
    github_created_at: asNullableIso(row.github_created_at),
    github_updated_at: asNullableIso(row.github_updated_at),
    last_synced_at: asNullableIso(row.last_synced_at),
    sync_status:
      typeof row.sync_status === 'string' ? row.sync_status : 'synced',
    sync_error: row.sync_error == null ? null : String(row.sync_error),
    created_at: asIso(row.created_at),
    updated_at: asIso(row.updated_at),
    project: project
      ? {
          id: String(project.id ?? ''),
          name: String(project.name ?? ''),
          key: String(project.key ?? ''),
        }
      : null,
  };
}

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

export type { IssueState };
