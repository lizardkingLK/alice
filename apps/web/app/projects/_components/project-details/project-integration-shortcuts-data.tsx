'use client';

import { useEffect, useState } from 'react';
import type { ProjectIntegrationsSummary } from '@repo/types/api/v1';
import { ProjectIntegrationShortcuts } from '@/components/project-integration-shortcuts';
import { getProjectIntegrationsSummary } from '@/app/projects/_services/projects.integrations-summary.client';

export type ProjectIntegrationShortcutsDataProps = {
  readonly projectId: string;
  readonly refreshKey: string;
};

type LoadedSummary = {
  readonly requestKey: string;
  readonly summary: ProjectIntegrationsSummary | null;
};

/** Authorized summary loader for the supplementary project banner shortcuts. */
export function ProjectIntegrationShortcutsData({
  projectId,
  refreshKey,
}: Readonly<ProjectIntegrationShortcutsDataProps>) {
  const requestKey = `${projectId}:${refreshKey}`;
  const [loaded, setLoaded] = useState<LoadedSummary | null>(null);

  useEffect(() => {
    let cancelled = false;

    getProjectIntegrationsSummary(projectId)
      .then((summary) => {
        if (!cancelled) {
          setLoaded({
            requestKey,
            summary: summary.project_id === projectId ? summary : null,
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoaded({ requestKey, summary: null });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [projectId, requestKey]);

  const summary = loaded?.requestKey === requestKey ? loaded.summary : null;
  if (!summary) {
    return null;
  }

  return (
    <ProjectIntegrationShortcuts
      githubRepository={summary.source_control.repo}
      jiraSiteUrl={summary.project_management.site_url}
      jiraProjectKey={summary.project_management.project_key}
      figmaUrl={summary.design.figma.url}
    />
  );
}
