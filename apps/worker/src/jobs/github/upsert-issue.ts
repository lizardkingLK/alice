import {
  isStaleGithubIssueUpdate,
  type GithubSyncIssuePayload,
} from '@repo/jobs';
import { prisma } from '../../lib/prisma';

export type UpsertSyncedIssueResult = {
  id: string;
  created: boolean;
  skippedStale: boolean;
  deleted: boolean;
};

const REMOVE_ACTIONS = new Set(['deleted', 'transferred']);

function parseTimestamp(value: string | null): Date | null {
  if (!value) {
    return null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Idempotent upsert (or delete) of a synced GitHub issue for one Alice project.
 */
export async function upsertSyncedIssue(input: {
  projectId: string;
  payload: GithubSyncIssuePayload;
  repoOwner?: string;
  repoName?: string;
}): Promise<UpsertSyncedIssueResult> {
  const repoOwner = input.repoOwner ?? input.payload.repoOwner;
  const repoName = input.repoName ?? input.payload.repoName;
  const uniqueWhere = {
    project_id_vendor_repo_owner_repo_name_issue_number: {
      project_id: input.projectId,
      vendor: 'github' as const,
      repo_owner: repoOwner,
      repo_name: repoName,
      issue_number: input.payload.issueNumber,
    },
  };

  if (REMOVE_ACTIONS.has(input.payload.action)) {
    const deleted = await prisma.version_control_issues.deleteMany({
      where: {
        project_id: input.projectId,
        vendor: 'github',
        repo_owner: repoOwner,
        repo_name: repoName,
        issue_number: input.payload.issueNumber,
      },
    });
    return {
      id: '',
      created: false,
      skippedStale: false,
      deleted: deleted.count > 0,
    };
  }

  const existing = await prisma.version_control_issues.findUnique({
    where: uniqueWhere,
    select: { id: true, github_updated_at: true },
  });

  const incomingUpdatedAt = parseTimestamp(input.payload.githubUpdatedAt);
  if (
    existing &&
    isStaleGithubIssueUpdate({
      existingUpdatedAt: existing.github_updated_at,
      incomingUpdatedAt,
    })
  ) {
    return {
      id: existing.id,
      created: false,
      skippedStale: true,
      deleted: false,
    };
  }

  const now = new Date();
  const githubCreatedAt = parseTimestamp(input.payload.githubCreatedAt);
  const row = await prisma.version_control_issues.upsert({
    where: uniqueWhere,
    create: {
      project_id: input.projectId,
      vendor: 'github',
      repo_owner: repoOwner,
      repo_name: repoName,
      issue_number: input.payload.issueNumber,
      external_id: input.payload.externalId,
      title: input.payload.title,
      body: input.payload.body,
      state: input.payload.state,
      state_reason: input.payload.stateReason,
      labels: input.payload.labels,
      assignees: input.payload.assignees,
      author_login: input.payload.authorLogin,
      html_url: input.payload.htmlUrl,
      github_created_at: githubCreatedAt,
      github_updated_at: incomingUpdatedAt,
      last_synced_at: now,
      sync_status: 'synced',
      sync_error: null,
    },
    update: {
      external_id: input.payload.externalId,
      title: input.payload.title,
      body: input.payload.body,
      state: input.payload.state,
      state_reason: input.payload.stateReason,
      labels: input.payload.labels,
      assignees: input.payload.assignees,
      author_login: input.payload.authorLogin,
      html_url: input.payload.htmlUrl,
      github_created_at: githubCreatedAt ?? undefined,
      github_updated_at: incomingUpdatedAt,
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
    deleted: false,
  };
}
