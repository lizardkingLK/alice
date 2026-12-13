'use client';

import { apiFetch } from '@/lib/api/api-fetch.mutations.use.client';
import type { SyncProjectIssuesResult } from '@/app/issues/_types/issues.types';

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
