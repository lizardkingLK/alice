'use client';

import type {
  CreateIssueBody,
  SyncProjectIssuesResult,
  UpdateIssueBody,
} from '@repo/types';
import { apiFetch } from '@/lib/api/api-fetch.mutations.use.client';
import { mapIssueApiRow } from '@/app/issues/_helpers/map-issue-api-row';
import type { IssueListItem } from '@/app/issues/_types/issues.types';

export type { SyncProjectIssuesResult };

/** Manager+ backfill / resync for a project-bound GitHub repo. */
export async function syncProjectIssuesFromGithub(
  projectId: string
): Promise<SyncProjectIssuesResult> {
  const response = await apiFetch<{ data: SyncProjectIssuesResult }>(
    '/api/issues/sync',
    {
      method: 'POST',
      body: JSON.stringify({ projectId }),
    }
  );
  return response.data;
}

export async function createGithubIssue(
  body: CreateIssueBody
): Promise<IssueListItem> {
  const response = await apiFetch<{ data: Record<string, unknown> }>(
    '/api/issues',
    {
      method: 'POST',
      body: JSON.stringify(body),
    }
  );
  return mapIssueApiRow(response.data);
}

export async function updateGithubIssue(
  issueId: string,
  body: UpdateIssueBody
): Promise<IssueListItem> {
  const response = await apiFetch<{ data: Record<string, unknown> }>(
    `/api/issues/${issueId}`,
    {
      method: 'PATCH',
      body: JSON.stringify(body),
    }
  );
  return mapIssueApiRow(response.data);
}
