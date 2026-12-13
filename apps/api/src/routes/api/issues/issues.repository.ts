import {
  issueDetailSelect,
  issueListSelect,
  paginationMeta,
  type Database,
  type IssueDetailRow,
  type IssueListRow,
  type ListIssuesQuery,
} from '@repo/types';
import { Prisma } from '@repo/types/prisma';
import type { SupabaseClient } from '@supabase/supabase-js';
import { listAccessibleProjectIds } from '../../../lib/project-access';
import { prisma } from '../../../lib/prisma';

export type ListIssuesPaginatedResult = {
  data: IssueListRow[];
  totalCount: number;
  page: number;
  limit: number;
  totalPages: number;
};

function buildListWhere(
  accessibleProjectIds: readonly string[],
  query: ListIssuesQuery
): Prisma.version_control_issuesWhereInput {
  const projectIds = query.projectId
    ? accessibleProjectIds.filter((id) => id === query.projectId)
    : [...accessibleProjectIds];

  const where: Prisma.version_control_issuesWhereInput = {
    project_id: { in: projectIds },
  };

  if (query.state) {
    where.state = query.state;
  }

  if (query.search) {
    where.title = { contains: query.search, mode: 'insensitive' };
  }

  if (query.label) {
    // jsonb @> — matches label objects even when they include color/description.
    where.labels = {
      array_contains: [{ name: query.label }],
    };
  }

  if (query.assignee) {
    where.assignees = {
      array_contains: [{ login: query.assignee }],
    };
  }

  return where;
}

export class IssuesRepository {
  constructor(private readonly db: SupabaseClient<Database>) {}

  listAccessibleProjectIds(actorId: string): Promise<string[]> {
    return listAccessibleProjectIds(this.db, actorId);
  }

  async listIssuesPaginated(
    accessibleProjectIds: readonly string[],
    query: ListIssuesQuery
  ): Promise<ListIssuesPaginatedResult> {
    if (accessibleProjectIds.length === 0) {
      return {
        data: [],
        ...paginationMeta(0, query.page, query.limit),
      };
    }

    if (query.projectId && !accessibleProjectIds.includes(query.projectId)) {
      return {
        data: [],
        ...paginationMeta(0, query.page, query.limit),
      };
    }

    const where = buildListWhere(accessibleProjectIds, query);
    const skip = (query.page - 1) * query.limit;

    const [data, totalCount] = await Promise.all([
      prisma.version_control_issues.findMany({
        where,
        select: issueListSelect,
        orderBy: [
          { github_updated_at: 'desc' },
          { issue_number: 'desc' },
          { id: 'asc' },
        ],
        skip,
        take: query.limit,
      }),
      prisma.version_control_issues.count({ where }),
    ]);

    return {
      data,
      ...paginationMeta(totalCount, query.page, query.limit),
    };
  }

  async findIssueById(
    id: string,
    accessibleProjectIds: readonly string[]
  ): Promise<IssueDetailRow | null> {
    if (accessibleProjectIds.length === 0) {
      return null;
    }

    return prisma.version_control_issues.findFirst({
      where: {
        id,
        project_id: { in: [...accessibleProjectIds] },
      },
      select: issueDetailSelect,
    });
  }
}
