'use client';

import type { IssueAssignee } from '@repo/types';
import { apiFetch } from '@/lib/api/api-fetch.reads.use.client';

/** GitHub users who can be assigned on the bound repository. */
export async function listIssueAssignees(
  projectId: string
): Promise<IssueAssignee[]> {
  const params = new URLSearchParams({ projectId });
  const response = await apiFetch<{ data: IssueAssignee[] }>(
    `/api/issues/assignees?${params.toString()}`
  );
  return response.data;
}
