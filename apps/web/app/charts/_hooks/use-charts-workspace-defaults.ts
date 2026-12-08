'use client';

import { useCallback, useMemo } from 'react';
import type { BoardDefaultsPreference } from '@/app/board/_helpers/board-defaults-storage';
import { useOptionalGlobalProject } from '@/components/projects/global-project-provider';
import type { Project } from '@/app/projects/_services/projects.mutations.shared';
import type { Sprint } from '@/app/sprints/_services/sprints.mutations.client';

type UseChartsWorkspaceDefaultsOptions = {
  readonly userId: string | null;
  readonly projects: readonly Project[];
  readonly sprints: readonly Sprint[];
};

/**
 * Workspace defaults for Charts (no URL rewrite).
 * Derives new-widget insert defaults from the effective global project
 * selection while preserving existing widget scopes.
 */
export function useChartsWorkspaceDefaults({
  projects,
}: UseChartsWorkspaceDefaultsOptions) {
  const globalProject = useOptionalGlobalProject();
  const activeProjectId = globalProject?.activeProjectId ?? null;
  const activeProjectKey = globalProject?.activeProjectKey ?? null;

  const savedPreference = useMemo<BoardDefaultsPreference | null>(() => {
    if (!activeProjectId) {
      return null;
    }
    const matched = projects.find((project) => project.id === activeProjectId);
    if (!matched) {
      return null;
    }
    return {
      projectId: matched.id,
      sprintId: null,
      projectKey: activeProjectKey ?? matched.key,
    };
  }, [activeProjectId, activeProjectKey, projects]);

  const saveDefaults = useCallback(() => {
    // Legacy per-dialog workspace defaults retired in favor of global project selection.
  }, []);

  return {
    savedPreference,
    insertPreference: savedPreference,
    saveDefaults,
  };
}
