import type {
  ListIssuesFilters,
  PaginatedIssues,
} from '@/app/issues/_types/issues.types';
import { listIssuesPaginatedFromApi } from './issues.reads.api.server';

function emptyPage(page: number, limit: number): PaginatedIssues {
  return {
    data: [],
    page,
    limit,
    totalCount: 0,
    totalPages: 1,
  };
}

/**
 * Issues are stored in Prisma (`version_control_issues`) and exposed only via
 * Express — always read through the API (no supabase-js list path).
 */
export async function getIssuesPaginatedServer(
  page: number = 1,
  limit: number = 20,
  filters?: ListIssuesFilters
): Promise<PaginatedIssues> {
  if (filters?.projectId === '') {
    return emptyPage(page, limit);
  }

  return listIssuesPaginatedFromApi(page, limit, filters);
}
