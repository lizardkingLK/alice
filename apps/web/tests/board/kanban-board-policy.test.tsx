import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api/api-fetch.helper';
import { OPTIMISTIC_LOCK_ERROR_CODE } from '@repo/types';
import { BOARD_MOVE_FORBIDDEN_CODE } from '@repo/types/api/v1';
import { updateWorkItemStatus } from '@/app/work-items/_services/work-items.mutations.client';
import { toast } from '@repo/ui/components/ui/sonner';
import { BOARD_MOVE_CONFLICT_TITLE } from '@/app/board/_helpers/board-move-conflict-toast';
import { KanbanBoard } from '@/app/board/_components/kanban-board';
import { TooltipProvider } from '@repo/ui/components/ui/tooltip';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/board',
  useSearchParams: () => new URLSearchParams('project=project-1'),
}));
vi.mock('@/components/realtime/realtime-provider', () => ({
  useRealtime: () => ({ isUserOnline: () => false }),
}));
vi.mock('@/app/board/_hooks/use-board-defaults-bootstrap', () => ({
  useBoardDefaultsBootstrap: () => ({
    savedPreference: null,
    savedDefaultsApplied: false,
    urlFiltersActive: false,
    saveDefaults: vi.fn(),
    resetUrlFilters: vi.fn(),
  }),
}));
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    channel: () => ({
      on: () => ({ subscribe: vi.fn() }),
    }),
    removeChannel: vi.fn(),
  }),
}));
vi.mock(
  '@/app/work-items/_components/work-item-registry/work-items-filter-dialog',
  () => ({
    WorkItemsFilterDialog: () => null,
  })
);
vi.mock(
  '@/app/work-items/_components/work-item-form/work-item-form-dialog',
  () => ({
    WorkItemFormDialog: ({
      open,
      title,
      projects,
    }: {
      open: boolean;
      title: string;
      projects: Array<{ key: string }>;
    }) =>
      open ? (
        <div role="dialog" aria-label={title}>
          <span data-testid="create-dialog-projects">
            {projects.map((project) => project.key).join(',')}
          </span>
        </div>
      ) : null,
  })
);
vi.mock(
  '@/app/work-items/_components/work-item-description/work-item-description-view',
  () => ({
    DescriptionView: () => null,
  })
);
vi.mock('@/app/work-items/_services/work-items.mutations.client', () => ({
  updateWorkItemStatus: vi.fn(),
}));
vi.mock('@repo/ui/components/ui/sonner', () => ({
  toast: { error: vi.fn(), success: vi.fn(), message: vi.fn() },
}));

const columns = [
  { id: 'new', name: 'New', status: 'New' as const },
  { id: 'todo', name: 'To Do', status: 'ToDo' as const },
  { id: 'development', name: 'Development', status: 'InProgress' as const },
  { id: 'code-review', name: 'Code Review', status: 'InProgress' as const },
  { id: 'testing', name: 'Testing', status: 'Testing' as const },
  { id: 'done', name: 'Done', status: 'Done' as const },
];

const item = {
  id: '22222222-2222-4222-8222-222222222222',
  project_id: '33333333-3333-4333-8333-333333333333',
  sprint_id: null,
  parent_id: null,
  title: 'Restricted move',
  type: 'Task' as const,
  priority: 'medium' as const,
  description: null,
  labels: [],
  assignee_id: null,
  reporter_id: null,
  due_date: null,
  story_points: null,
  status: 'InProgress' as const,
  board_column_id: 'development',
  record_status: 'active' as const,
  done_at: null,
  created_by: null,
  created_at: '2026-09-10T00:00:00.000Z',
  updated_by: null,
  updated_at: '2026-09-10T00:00:00.000Z',
  jira_issue_key: null,
  assignee: null,
  reporter: null,
};

describe('Kanban board policy denial', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rolls back an optimistic move and shows a safe toast on policy 403', async () => {
    vi.mocked(updateWorkItemStatus).mockRejectedValue(
      new ApiError('Forbidden', 403, { code: BOARD_MOVE_FORBIDDEN_CODE })
    );

    render(
      <TooltipProvider>
        <KanbanBoard
          boardColumns={columns}
          usesCustomBoardConfig
          initialWorkItems={[item] as never}
          projects={[]}
          sprints={[]}
          projectFilter="project-1"
          sprintFilter=""
          allowAllFilters
          userId="actor-1"
          needsClientBootstrap={false}
        />
      </TooltipProvider>
    );

    fireEvent.click(
      within(screen.getByRole('region', { name: 'Development' })).getByText(
        'Restricted move'
      )
    );
    fireEvent.click(screen.getByRole('button', { name: 'Code Review' }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('Move blocked', {
        description:
          'You do not have permission to move this item from Development to Code Review.',
      })
    );
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]!);

    expect(
      within(screen.getByRole('region', { name: 'Development' })).getByText(
        'Restricted move'
      )
    ).toBeInTheDocument();
    expect(
      screen.queryByText(
        'You do not have permission to perform this board movement.'
      )
    ).not.toBeInTheDocument();
  });

  it('toasts and rebases on optimistic lock 409 instead of a merge dialog', async () => {
    vi.mocked(updateWorkItemStatus).mockRejectedValue(
      new ApiError('Conflict', 409, {
        code: OPTIMISTIC_LOCK_ERROR_CODE,
        serverEntity: {
          ...item,
          status: 'Testing',
          board_column_id: 'testing',
          updated_at: '2026-09-11T00:00:00.000Z',
        },
      })
    );

    render(
      <TooltipProvider>
        <KanbanBoard
          boardColumns={columns}
          usesCustomBoardConfig
          initialWorkItems={[item] as never}
          projects={[]}
          sprints={[]}
          projectFilter="project-1"
          sprintFilter=""
          allowAllFilters
          userId="actor-1"
          needsClientBootstrap={false}
        />
      </TooltipProvider>
    );

    fireEvent.click(
      within(screen.getByRole('region', { name: 'Development' })).getByText(
        'Restricted move'
      )
    );
    fireEvent.click(screen.getByRole('button', { name: 'Code Review' }));

    await waitFor(() =>
      expect(toast.message).toHaveBeenCalledWith(BOARD_MOVE_CONFLICT_TITLE, {
        description: 'The board was updated to the latest placement.',
      })
    );
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]!);

    expect(
      within(screen.getByRole('region', { name: 'Testing' })).getByText(
        'Restricted move'
      )
    ).toBeInTheDocument();
  });
});

describe('Kanban board archived project creation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('opens the Create Work Item dialog with active projects only', () => {
    render(
      <TooltipProvider>
        <KanbanBoard
          boardColumns={columns}
          usesCustomBoardConfig
          initialWorkItems={[]}
          projects={
            [
              {
                id: 'project-active',
                key: 'ACTIVE',
                name: 'Active project',
                status: 'active',
                deleted_at: null,
              },
              {
                id: 'project-archived',
                key: 'ARCHIVED',
                name: 'Archived project',
                status: 'archived',
                deleted_at: null,
              },
            ] as never
          }
          sprints={[]}
          projectFilter="all"
          sprintFilter=""
          allowAllFilters
          userId="actor-1"
          needsClientBootstrap={false}
        />
      </TooltipProvider>
    );

    fireEvent.click(
      screen.getByRole('button', { name: 'Create work item in New' })
    );

    expect(
      within(
        screen.getByRole('dialog', { name: 'Create Work Item' })
      ).getByTestId('create-dialog-projects')
    ).toHaveTextContent(/^ACTIVE$/);
  });

  it('disables creation while retaining authorized archived project viewing', () => {
    const archivedItem = {
      ...item,
      project_id: 'project-archived',
      title: 'Archived project item',
      status: 'New' as const,
      board_column_id: 'new',
    };

    render(
      <TooltipProvider>
        <KanbanBoard
          boardColumns={columns}
          usesCustomBoardConfig
          initialWorkItems={[archivedItem] as never}
          projects={
            [
              {
                id: 'project-archived',
                key: 'ARCHIVED',
                name: 'Archived project',
                status: 'archived',
                deleted_at: null,
              },
            ] as never
          }
          sprints={[]}
          projectFilter="project-archived"
          sprintFilter=""
          allowAllFilters
          userId="actor-1"
          needsClientBootstrap={false}
        />
      </TooltipProvider>
    );

    expect(
      screen.getByRole('button', { name: 'Create work item in New' })
    ).toBeDisabled();
    fireEvent.click(screen.getByText('Archived project item'));
    expect(
      screen.getByRole('link', { name: /open details/i })
    ).toBeInTheDocument();
  });
});
