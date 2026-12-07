'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  GLOBAL_PROJECT_ALL,
  GLOBAL_PROJECT_CHANGED_EVENT,
  clearGlobalProjectCookie,
  writeGlobalProjectCookie,
  type GlobalProjectChangedDetail,
  type GlobalProjectOption,
} from '@/lib/projects/global-project-cookie';
import type {
  GlobalProjectResolutionSource,
  ResolvedGlobalProjectState,
} from '@/lib/projects/resolve-global-project';

export type GlobalProjectContextValue = {
  readonly userId: string | null;
  readonly projects: readonly GlobalProjectOption[];
  readonly activeProjectId: string | null;
  readonly activeProjectKey: string | null;
  readonly activeProject: GlobalProjectOption | null;
  readonly isActiveProjectArchived: boolean;
  readonly savedProjectId: string | null;
  readonly savedProjectKey: string | null;
  readonly source: GlobalProjectResolutionSource;
  readonly isRouteOverride: boolean;
  readonly isExplicitRouteUnauthorized: boolean;
  readonly isAllProjects: boolean;
  /**
   * Persist a new saved global project preference for the signed-in user.
   * Passing `null` or `"all"` selects All Projects. Ignores project IDs that
   * are not in the viewer's authorized active project list.
   */
  // eslint-disable-next-line no-unused-vars -- context method signature
  readonly setSavedProject: (projectId: string | null) => void;
  /** Clear the saved global project preference (select All Projects). */
  readonly clearSavedProject: () => void;
};

const GlobalProjectContext = createContext<GlobalProjectContextValue | null>(
  null
);

type GlobalProjectProviderProps = {
  readonly userId: string | null;
  readonly initialState: ResolvedGlobalProjectState;
  readonly children: ReactNode;
};

export function GlobalProjectProvider({
  userId,
  initialState,
  children,
}: Readonly<GlobalProjectProviderProps>) {
  const [state, setState] = useState<ResolvedGlobalProjectState>(initialState);

  useEffect(() => {
    setState(initialState);
  }, [initialState]);

  // Self-heal stale, malformed, mismatched-user, or revoked cookies on mount.
  useEffect(() => {
    if (initialState.shouldClearStaleCookie) {
      clearGlobalProjectCookie(userId);
    }
  }, [initialState.shouldClearStaleCookie, userId]);

  const applySavedProjectId = useCallback((nextProjectId: string | null) => {
    setState((prev) => {
      const matched = nextProjectId
        ? (prev.projects.find((project) => project.id === nextProjectId) ??
          null)
        : null;

      if (nextProjectId && !matched) {
        return prev;
      }

      const savedProjectId = matched?.id ?? null;
      const savedProjectKey = matched?.key ?? null;

      if (prev.isRouteOverride) {
        return {
          ...prev,
          savedProjectId,
          savedProjectKey,
          shouldClearStaleCookie: false,
        };
      }

      return {
        ...prev,
        activeProjectId: savedProjectId,
        activeProjectKey: savedProjectKey,
        activeProject: matched,
        isActiveProjectArchived: false,
        savedProjectId,
        savedProjectKey,
        source: savedProjectId ? 'cookie' : 'default-all',
        shouldClearStaleCookie: false,
      };
    });
  }, []);

  // Sync same-tab cookie updates emitted by other helpers/components.
  useEffect(() => {
    const handleChanged = (event: Event) => {
      const customEvent = event as CustomEvent<GlobalProjectChangedDetail>;
      const detail = customEvent.detail;
      if (!detail || detail.userId !== userId) {
        return;
      }
      applySavedProjectId(detail.projectId);
    };

    window.addEventListener(GLOBAL_PROJECT_CHANGED_EVENT, handleChanged);
    return () => {
      window.removeEventListener(GLOBAL_PROJECT_CHANGED_EVENT, handleChanged);
    };
  }, [applySavedProjectId, userId]);

  const setSavedProject = useCallback(
    (nextProjectId: string | null) => {
      if (!userId) {
        return;
      }

      if (!nextProjectId || nextProjectId === GLOBAL_PROJECT_ALL) {
        clearGlobalProjectCookie(userId);
        applySavedProjectId(null);
        return;
      }

      const matched = state.projects.find(
        (project) => project.id === nextProjectId
      );
      if (!matched) {
        return;
      }

      writeGlobalProjectCookie(userId, matched.id);
      applySavedProjectId(matched.id);
    },
    [applySavedProjectId, state.projects, userId]
  );

  const clearSavedProject = useCallback(() => {
    setSavedProject(null);
  }, [setSavedProject]);

  const value = useMemo<GlobalProjectContextValue>(() => {
    const activeProject =
      state.activeProject ??
      (state.activeProjectId
        ? (state.projects.find(
            (project) => project.id === state.activeProjectId
          ) ?? null)
        : null);

    return {
      userId,
      projects: state.projects,
      activeProjectId: state.activeProjectId,
      activeProjectKey: state.activeProjectKey,
      activeProject,
      isActiveProjectArchived: state.isActiveProjectArchived,
      savedProjectId: state.savedProjectId,
      savedProjectKey: state.savedProjectKey,
      source: state.source,
      isRouteOverride: state.isRouteOverride,
      isExplicitRouteUnauthorized: state.isExplicitRouteUnauthorized,
      isAllProjects:
        state.activeProjectId === null && !state.isExplicitRouteUnauthorized,
      setSavedProject,
      clearSavedProject,
    };
  }, [clearSavedProject, setSavedProject, state, userId]);

  return (
    <GlobalProjectContext.Provider value={value}>
      {children}
    </GlobalProjectContext.Provider>
  );
}

/** Access the global project context. Throws if rendered outside `GlobalProjectProvider`. */
export function useGlobalProject(): GlobalProjectContextValue {
  const context = useContext(GlobalProjectContext);
  if (!context) {
    throw new Error(
      'useGlobalProject must be used within a GlobalProjectProvider'
    );
  }
  return context;
}

/** Optional variant that returns `null` when rendered outside `DashboardShell`. */
export function useOptionalGlobalProject(): GlobalProjectContextValue | null {
  return useContext(GlobalProjectContext);
}
