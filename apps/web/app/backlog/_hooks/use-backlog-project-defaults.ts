'use client';

import { useCallback, useEffect, useState } from 'react';
import type { BoardDefaultsPreference } from '@/app/board/_helpers/board-defaults-storage';
import {
  preferenceToProjectFilter,
  preferenceToSprintFilter,
} from '@/app/board/_helpers/workspace-defaults-shared';
import { useWorkspaceDefaultsSession } from '@/app/board/_hooks/use-workspace-defaults-session';
import type { Project as DbProject } from '@/app/projects/_services/projects.mutations.client';
import type { Sprint } from '@/app/sprints/_services/sprints.mutations.client';

type UseBacklogProjectDefaultsOptions = {
  readonly userId: string | null;
  readonly projects: readonly DbProject[];
  readonly sprints: readonly Sprint[];
  /** When set, project filter is locked to this project (nested project backlog). */
  readonly lockedProjectId?: string | null;
};

export function useBacklogProjectDefaults({
  userId,
  projects,
  sprints,
  lockedProjectId,
}: UseBacklogProjectDefaultsOptions) {
  const [projectFilter, setProjectFilter] = useState(lockedProjectId ?? 'all');
  const [sprintFilter, setSprintFilter] = useState('');

  const applyPreferenceFilters = useCallback(
    (preference: BoardDefaultsPreference | null) => {
      if (lockedProjectId) {
        setProjectFilter(lockedProjectId);
        setSprintFilter(preference ? preferenceToSprintFilter(preference) : '');
        return;
      }
      if (!preference) {
        setProjectFilter('all');
        setSprintFilter('');
        return;
      }
      setProjectFilter(preferenceToProjectFilter(preference));
      setSprintFilter(preferenceToSprintFilter(preference));
    },
    [lockedProjectId]
  );

  const { savedPreference, saveDefaults } = useWorkspaceDefaultsSession({
    userId,
    projects,
    sprints,
  });

  // Keep project filter synced with server-resolved/locked project scope
  // rather than overriding it from legacy localStorage project defaults.
  // Preserve valid sprint selections when sprint data refreshes.
  useEffect(() => {
    const nextProject = lockedProjectId ?? 'all';
    setProjectFilter(nextProject);
    setSprintFilter((currentSprint) => {
      if (!currentSprint) {
        return '';
      }
      const sprint = sprints.find((entry) => entry.id === currentSprint);
      if (!sprint) {
        return '';
      }
      if (nextProject !== 'all' && sprint.project?.id !== nextProject) {
        return '';
      }
      return currentSprint;
    });
  }, [lockedProjectId, sprints]);

  const updateProjectFilter = useCallback(
    (nextProjectFilter: string, nextSprintFilter?: string) => {
      if (lockedProjectId) {
        setProjectFilter(lockedProjectId);
        if (nextSprintFilter !== undefined) {
          setSprintFilter(
            nextSprintFilter === 'all' || !nextSprintFilter
              ? ''
              : nextSprintFilter
          );
        }
        return;
      }
      setProjectFilter(nextProjectFilter);
      if (nextSprintFilter !== undefined) {
        setSprintFilter(
          nextSprintFilter === 'all' || !nextSprintFilter
            ? ''
            : nextSprintFilter
        );
        return;
      }
      if (nextProjectFilter === 'all') {
        setSprintFilter('');
        return;
      }
      if (!sprintFilter) {
        return;
      }
      const sprint = sprints.find((entry) => entry.id === sprintFilter);
      if (sprint?.project?.id !== nextProjectFilter) {
        setSprintFilter('');
      }
    },
    [lockedProjectId, sprintFilter, sprints]
  );

  const updateSprintFilter = useCallback((nextSprintFilter: string) => {
    setSprintFilter(
      nextSprintFilter === 'all' || !nextSprintFilter ? '' : nextSprintFilter
    );
  }, []);

  const savedDefaultsApplied =
    savedPreference !== null &&
    preferenceToProjectFilter(savedPreference) === projectFilter &&
    preferenceToSprintFilter(savedPreference) === sprintFilter;

  const resetFiltersToDefaults = useCallback(() => {
    applyPreferenceFilters(savedPreference);
  }, [applyPreferenceFilters, savedPreference]);

  return {
    projectFilter,
    setProjectFilter: updateProjectFilter,
    sprintFilter,
    setSprintFilter: updateSprintFilter,
    savedPreference,
    savedDefaultsApplied,
    saveDefaults,
    resetFiltersToDefaults,
  };
}
