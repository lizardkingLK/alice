/**
 * Shared KanbanBoard dependency stubs.
 * Register from each board spec with (Vitest only hoists `vi.mock` in the
 * test file itself):
 *
 * ```ts
 * vi.mock('next/navigation', () => import('../mocks/next-navigation'));
 * vi.mock('@/components/realtime/realtime-provider', () =>
 *   import('../mocks/kanban-board-deps')
 * );
 * vi.mock('@/app/board/_hooks/use-board-defaults-bootstrap', () =>
 *   import('../mocks/kanban-board-deps')
 * );
 * vi.mock('@/lib/supabase/client', () => import('../mocks/kanban-board-deps'));
 * vi.mock(
 *   '@/app/work-items/_components/work-item-registry/work-items-filter-dialog',
 *   () => import('../mocks/kanban-board-deps')
 * );
 * vi.mock(
 *   '@/app/work-items/_components/work-item-form/work-item-form-dialog',
 *   () => import('../mocks/kanban-board-deps')
 * );
 * vi.mock(
 *   '@/app/work-items/_components/work-item-description/work-item-description-view',
 *   () => import('../mocks/kanban-board-deps')
 * );
 * ```
 */
import { vi, type Mock } from 'vitest';
import {
  configureNextNavigationMock,
  resetNextNavigationMock,
} from './next-navigation';

type BoardDefaultsBootstrapMock = {
  readonly savedPreference: null;
  readonly savedDefaultsApplied: boolean;
  readonly urlFiltersActive: boolean;
  readonly saveDefaults: Mock;
  readonly resetUrlFilters: Mock;
};

type SupabaseBrowserClientMock = {
  readonly channel: () => {
    readonly on: () => {
      readonly subscribe: Mock;
    };
  };
  readonly removeChannel: Mock;
};

export function useRealtime() {
  return { isUserOnline: () => false };
}

export function useBoardDefaultsBootstrap(): BoardDefaultsBootstrapMock {
  return {
    savedPreference: null,
    savedDefaultsApplied: false,
    urlFiltersActive: false,
    saveDefaults: vi.fn(),
    resetUrlFilters: vi.fn(),
  };
}

export function createClient(): SupabaseBrowserClientMock {
  return {
    channel: () => ({
      on: () => ({ subscribe: vi.fn() }),
    }),
    removeChannel: vi.fn(),
  };
}

export function WorkItemsFilterDialog() {
  return null;
}

export function WorkItemFormDialog() {
  return null;
}

export function DescriptionView() {
  return null;
}

export function resetKanbanBoardNavigation(options?: {
  readonly pathname?: string;
  readonly searchParams?: Record<string, string>;
}) {
  resetNextNavigationMock();
  configureNextNavigationMock({
    pathname: options?.pathname ?? '/board',
    searchParams: options?.searchParams ?? { project: 'project-1' },
  });
}
