import {
  githubRepoFromVcExternal,
  issueDetailSelect,
  issueListSelect,
  paginationMeta,
  type Database,
  type IssueDetailRow,
  type IssueListRow,
  type ListIssuesQuery,
} from '@repo/types';
import { isStaleGithubIssueUpdate } from '@repo/jobs';
import { Prisma } from '@repo/types/prisma';
import type { SupabaseClient } from '@supabase/supabase-js';
import { listAccessibleProjectIds } from '../../../lib/project-access';
import { prisma } from '../../../lib/prisma';

export type ProjectGithubBinding = {
  projectId: string;
  connectionId: string;
  repoOwner: string;
  repoName: string;
  repo: string;
};

export type GithubIssueUpsertInput = {
  projectId: string;
  repoOwner: string;
  repoName: string;
  issueNumber: number;
  externalId: string | null;
  title: string;
  body: string | null;
  state: 'open' | 'closed';
  stateReason: string | null;
  labels: Array<{ name: string; color?: string; description?: string }>;
  assignees: Array<{ login: string; avatarUrl?: string }>;
  authorLogin: string | null;
  htmlUrl: string;
  githubCreatedAt: Date | null;
  githubUpdatedAt: Date | null;
};

export type GithubIssueUpsertResult = {
  id: string;
  created: boolean;
  skippedStale: boolean;
};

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

  findIssueById(
    id: string,
    accessibleProjectIds: readonly string[]
  ): Promise<IssueDetailRow | null> {
    if (accessibleProjectIds.length === 0) {
      return Promise.resolve(null);
    }

    return prisma.version_control_issues.findFirst({
      where: {
        id,
        project_id: { in: [...accessibleProjectIds] },
      },
      select: issueDetailSelect,
    });
  }

  async findProjectGithubBinding(
    projectId: string
  ): Promise<ProjectGithubBinding | null> {
    const project = await prisma.projects.findFirst({
      where: { id: projectId, deleted_at: null },
      select: {
        id: true,
        vc_connection_id: true,
        vc_external: true,
      },
    });

    if (!project?.vc_connection_id) {
      return null;
    }

    const repo = githubRepoFromVcExternal(project.vc_external);
    if (!repo?.includes('/')) {
      return null;
    }

    const [repoOwner, repoName] = repo.split('/');
    if (!repoOwner || !repoName) {
      return null;
    }

    return {
      projectId: project.id,
      connectionId: project.vc_connection_id,
      repoOwner,
      repoName,
      repo,
    };
  }

  async markSyncError(issueId: string, message: string): Promise<void> {
    await prisma.version_control_issues.update({
      where: { id: issueId },
      data: {
        sync_status: 'error',
        sync_error: message.slice(0, 2000),
        updated_at: new Date(),
      },
    });
  }

  async upsertFromGithub(
    input: GithubIssueUpsertInput
  ): Promise<GithubIssueUpsertResult> {
    const uniqueWhere = {
      project_id_vendor_repo_owner_repo_name_issue_number: {
        project_id: input.projectId,
        vendor: 'github' as const,
        repo_owner: input.repoOwner,
        repo_name: input.repoName,
        issue_number: input.issueNumber,
      },
    };

    const existing = await prisma.version_control_issues.findUnique({
      where: uniqueWhere,
      select: { id: true, github_updated_at: true },
    });

    if (
      existing &&
      isStaleGithubIssueUpdate({
        existingUpdatedAt: existing.github_updated_at,
        incomingUpdatedAt: input.githubUpdatedAt,
      })
    ) {
      return {
        id: existing.id,
        created: false,
        skippedStale: true,
      };
    }

    const now = new Date();
    const row = await prisma.version_control_issues.upsert({
      where: uniqueWhere,
      create: {
        project_id: input.projectId,
        vendor: 'github',
        repo_owner: input.repoOwner,
        repo_name: input.repoName,
        issue_number: input.issueNumber,
        external_id: input.externalId,
        title: input.title,
        body: input.body,
        state: input.state,
        state_reason: input.stateReason,
        labels: input.labels,
        assignees: input.assignees,
        author_login: input.authorLogin,
        html_url: input.htmlUrl,
        github_created_at: input.githubCreatedAt,
        github_updated_at: input.githubUpdatedAt,
        last_synced_at: now,
        sync_status: 'synced',
        sync_error: null,
      },
      update: {
        external_id: input.externalId,
        title: input.title,
        body: input.body,
        state: input.state,
        state_reason: input.stateReason,
        labels: input.labels,
        assignees: input.assignees,
        author_login: input.authorLogin,
        html_url: input.htmlUrl,
        github_created_at: input.githubCreatedAt ?? undefined,
        github_updated_at: input.githubUpdatedAt,
        last_synced_at: now,
        sync_status: 'synced',
        sync_error: null,
        updated_at: now,
      },
      select: { id: true },
    });

    return {
      id: row.id,
      created: existing == null,
      skippedStale: false,
    };
  }
}
