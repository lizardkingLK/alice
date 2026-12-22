import type { IssueListItem } from '@/app/issues/_types/issues.types';
import { paginationFactory } from '../factories/pagination.factory';
import { projectFactory } from '../factories/project.factory';

export const ISSUES_PAGE_SIZE = 20;

export function thisGithubProject() {
  return projectFactory.build({
    id: 'proj-this',
    name: 'Alice',
    key: 'THIS',
    github_repo: 'lizardkingLK/alice',
    github_connection_id: 'conn-1',
  });
}

export function issuesPagination(totalCount = 1) {
  return paginationFactory.build({
    page: 1,
    limit: ISSUES_PAGE_SIZE,
    totalCount,
    totalPages: 1,
  });
}

export function issuesTableProps(issue: IssueListItem) {
  return {
    issues: [issue],
    pagination: issuesPagination(),
    emptyState: 'empty',
    onPageChange: () => {},
    onLimitChange: () => {},
    onSelectIssue: () => {},
  };
}

export function issuesWorkspaceProps(issue: IssueListItem) {
  return {
    issues: [issue],
    pagination: issuesPagination(),
    projects: [thisGithubProject()],
    stateFilter: 'all' as const,
    search: '',
    userRole: 'manager',
    effectiveProjectId: 'proj-this',
  };
}
