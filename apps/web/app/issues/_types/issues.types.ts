import type {
  IssueAssignee,
  IssueLabel,
  IssueState,
  IssueSyncStatus,
  SyncProjectIssuesResult,
} from '@repo/types';

export type { IssueAssignee, IssueLabel, IssueState, IssueSyncStatus };
export type { SyncProjectIssuesResult };

export type IssueProjectSummary = {
  readonly id: string;
  readonly name: string;
  readonly key: string;
};

/** Client/SSR list row — dates are ISO strings from Express JSON. */
export type IssueListItem = {
  readonly id: string;
  readonly project_id: string;
  readonly work_item_id: string | null;
  readonly vendor: string;
  readonly repo_owner: string;
  readonly repo_name: string;
  readonly issue_number: number;
  readonly external_id: string | null;
  readonly title: string;
  readonly body: string | null;
  readonly state: IssueState;
  readonly state_reason: string | null;
  readonly labels: IssueLabel[];
  readonly assignees: IssueAssignee[];
  readonly author_login: string | null;
  readonly html_url: string;
  readonly github_created_at: string | null;
  readonly github_updated_at: string | null;
  readonly last_synced_at: string | null;
  readonly sync_status: IssueSyncStatus | string;
  readonly sync_error: string | null;
  readonly created_at: string;
  readonly updated_at: string;
  readonly project: IssueProjectSummary | null;
};

export type PaginatedIssues = {
  readonly data: IssueListItem[];
  readonly totalCount: number;
  readonly page: number;
  readonly limit: number;
  readonly totalPages: number;
};

export type ListIssuesFilters = {
  readonly projectId?: string;
  readonly state?: IssueState;
  readonly search?: string;
  readonly label?: string;
  readonly assignee?: string;
};
