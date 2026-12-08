import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { KanbanBoard } from '@/app/board/_components/kanban-board';
import { TooltipProvider } from '@repo/ui/components/ui/tooltip';
import type { ProjectMembersByProjectId } from '@/app/projects/_services/projects.mutations.shared';
import { resetKanbanBoardNavigation } from '../mocks/kanban-board-deps';

vi.mock('next/navigation', () => import('../mocks/next-navigation'));
vi.mock(
  '@/components/realtime/realtime-provider',
  () => import('../mocks/kanban-board-deps')
);
vi.mock(
  '@/app/board/_hooks/use-board-defaults-bootstrap',
  () => import('../mocks/kanban-board-deps')
);
vi.mock('@/lib/supabase/client', () => import('../mocks/kanban-board-deps'));
vi.mock(
  '@/app/work-items/_components/work-item-registry/work-items-filter-dialog',
  () => import('../mocks/kanban-board-deps')
);
vi.mock(
  '@/app/work-items/_components/work-item-form/work-item-form-dialog',
  () => import('../mocks/kanban-board-deps')
);
vi.mock(
  '@/app/work-items/_components/work-item-description/work-item-description-view',
  () => import('../mocks/kanban-board-deps')
);

const columns = [
  { id: 'todo', name: 'To Do', status: 'ToDo' as const },
  { id: 'done', name: 'Done', status: 'Done' as const },
];

const projectMembersByProjectId: ProjectMembersByProjectId = {
  'project-1': [
    {
      project_id: 'project-1',
      user_id: 'user-assigned',
      status: 'active',
      created_at: '2026-01-01T00:00:00.000Z',
      user: {
        id: 'user-assigned',
        name: 'Assigned Ada',
        email: 'ada@alice.dev',
        role: 'member',
        profile_picture: null,
      },
    },
    {
      project_id: 'project-1',
      user_id: 'user-unassigned',
      status: 'active',
      created_at: '2026-01-01T00:00:00.000Z',
      user: {
        id: 'user-unassigned',
        name: 'Unassigned Uma',
        email: 'uma@alice.dev',
        role: 'member',
        profile_picture: null,
      },
    },
  ],
};

const assignedWorkItem = {
  id: '11111111-1111-4111-8111-111111111111',
  project_id: 'project-1',
  sprint_id: null,
  parent_id: null,
  title: 'Assigned card',
  type: 'Task' as const,
  priority: 'medium' as const,
  description: null,
  labels: [],
  assignee_id: 'user-assigned',
  reporter_id: null,
  due_date: null,
  story_points: null,
  status: 'ToDo' as const,
  board_column_id: 'todo',
  record_status: 'active' as const,
  done_at: null,
  created_by: null,
  created_at: '2026-09-10T00:00:00.000Z',
  updated_by: null,
  updated_at: '2026-09-10T00:00:00.000Z',
  jira_issue_key: null,
  assignee: {
    id: 'user-assigned',
    name: 'Assigned Ada',
    email: 'ada@alice.dev',
    profile_picture: null,
  },
  reporter: null,
};

describe('Kanban board assignee avatar filter', () => {
  beforeEach(() => {
    resetKanbanBoardNavigation();
  });

  it('shows every project member, including members with no assigned cards', () => {
    render(
      <TooltipProvider>
        <KanbanBoard
          boardColumns={columns}
          usesCustomBoardConfig={false}
          initialWorkItems={[assignedWorkItem] as never}
          projects={[
            {
              id: 'project-1',
              name: 'Project One',
              key: 'P1',
              status: 'active',
            } as never,
          ]}
          sprints={[]}
          projectMembersByProjectId={projectMembersByProjectId}
          projectFilter="project-1"
          sprintFilter=""
          allowAllFilters
          userId="actor-1"
          needsClientBootstrap={false}
        />
      </TooltipProvider>
    );

    expect(
      screen.getByRole('button', { name: 'Filter by Assigned Ada' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Filter by Unassigned Uma' })
    ).toBeInTheDocument();
  });
});
