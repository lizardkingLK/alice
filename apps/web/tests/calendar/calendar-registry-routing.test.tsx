import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Project } from '@/app/projects/_services/projects.mutations.client';
import type { Sprint } from '@/app/sprints/_services/sprints.mutations.client';
import { CalendarRegistry } from '@/app/calendar/_components/calendar-registry';

const pushMock = vi.fn();
let mockSearch = 'project=all&tab=calendar';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, refresh: vi.fn() }),
  usePathname: () => '/board',
  useSearchParams: () => new URLSearchParams(mockSearch),
}));

vi.mock('@/components/projects/global-project-provider', () => ({
  useOptionalGlobalProject: () => ({ isAllProjects: true }),
}));

vi.mock('@/app/calendar/_services/calendar.reads.actions', () => ({
  fetchCalendarScheduledWorkItems: vi.fn(async () => []),
}));

vi.mock('@/app/calendar/_helpers/calendar-unscheduled-panel-storage', () => ({
  readCalendarUnscheduledPanelOpen: () => false,
  writeCalendarUnscheduledPanelOpen: vi.fn(),
}));

vi.mock('@/app/calendar/_components/use-calendar-due-date-drag', () => ({
  useCalendarDueDateDrag: () => ({
    activeDropDate: null,
    draggedItemId: null,
    pendingDueDateIds: new Set<string>(),
    dueDateWarningOpen: false,
    dueDateWarning: '',
    shouldSuppressItemClick: () => false,
    handleItemDragStart: vi.fn(),
    handleItemDragEnd: vi.fn(),
    handleDayDragOver: vi.fn(),
    handleDayDragLeave: vi.fn(),
    handleDayDrop: vi.fn(),
    closeDueDateWarning: vi.fn(),
  }),
}));

vi.mock('@/app/calendar/_components/calendar-filter-dialog', () => ({
  CalendarFilterDialog: ({
    projectValue,
    sprintValue,
    onApplyFilters,
  }: {
    projectValue: string;
    sprintValue: string;
    // eslint-disable-next-line no-unused-vars -- callback signature
    onApplyFilters: (draft: {
      project: string;
      sprint: string;
      assignee: string;
      type: string;
    }) => void;
  }) => (
    <div
      data-testid="calendar-filter-state"
      data-project={projectValue}
      data-sprint={sprintValue}
    >
      <button
        type="button"
        onClick={() =>
          onApplyFilters({
            project: projectValue,
            sprint: 'sprint-1',
            assignee: 'all',
            type: 'all',
          })
        }
      >
        Select sprint one
      </button>
      <button
        type="button"
        onClick={() =>
          onApplyFilters({
            project: projectValue,
            sprint: 'sprint-2',
            assignee: 'all',
            type: 'all',
          })
        }
      >
        Select sprint two
      </button>
      <button
        type="button"
        onClick={() =>
          onApplyFilters({
            project: projectValue,
            sprint: 'all',
            assignee: 'all',
            type: 'all',
          })
        }
      >
        Clear sprint
      </button>
    </div>
  ),
}));

vi.mock('@/app/calendar/_components/calendar-month-grid', () => ({
  CalendarMonthGrid: () => <div data-testid="calendar-month-grid" />,
}));
vi.mock('@/app/calendar/_components/calendar-day-sheet', () => ({
  CalendarDaySheet: () => null,
}));
vi.mock('@/app/calendar/_components/calendar-due-date-warning-dialog', () => ({
  CalendarDueDateWarningDialog: () => null,
}));
vi.mock('@/app/calendar/_components/calendar-unscheduled-panel', () => ({
  CalendarUnscheduledPanel: () => null,
}));
vi.mock(
  '@/app/work-items/_components/work-item-form/work-item-form-dialog',
  () => ({ WorkItemFormDialog: () => null })
);

const projects = [
  {
    id: 'project-1',
    key: 'ALPHA',
    name: 'Alpha',
    status: 'active',
  } as Project,
];

const sprints = [
  {
    id: 'sprint-1',
    name: 'Sprint One',
    slug: 'sprint-one',
    status: 'active',
    project: { id: 'project-1', name: 'Alpha' },
  } as Sprint,
  {
    id: 'sprint-2',
    name: 'Sprint Two',
    slug: 'sprint-two',
    status: 'planned',
    project: { id: 'project-1', name: 'Alpha' },
  } as Sprint,
];

function calendarProps(projectFilter: string, sprintFilter: string) {
  return {
    projects,
    sprints,
    users: [],
    projectFilter,
    sprintFilter,
    allowAllFilters: true,
    userId: 'user-1',
    needsClientBootstrap: false,
  };
}

describe('CalendarRegistry sprint URL synchronization', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSearch = 'project=all&tab=calendar';
  });

  it('selects, replaces, clears, and restores a sprint in All Projects mode', async () => {
    const { rerender } = render(
      <CalendarRegistry {...calendarProps('all', '')} />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Select sprint one' }));
    expect(pushMock).toHaveBeenLastCalledWith(
      '/projects/all/board?tab=calendar&sprint=sprint-1'
    );
    expect(screen.getByTestId('calendar-filter-state')).toHaveAttribute(
      'data-sprint',
      'sprint-1'
    );

    fireEvent.click(screen.getByRole('button', { name: 'Select sprint two' }));
    expect(pushMock).toHaveBeenLastCalledWith(
      '/projects/all/board?tab=calendar&sprint=sprint-2'
    );
    expect(screen.getByTestId('calendar-filter-state')).toHaveAttribute(
      'data-sprint',
      'sprint-2'
    );

    fireEvent.click(screen.getByRole('button', { name: 'Clear sprint' }));
    expect(pushMock).toHaveBeenLastCalledWith(
      '/projects/all/board?tab=calendar'
    );
    expect(screen.getByTestId('calendar-filter-state')).toHaveAttribute(
      'data-sprint',
      'all'
    );

    mockSearch = 'project=all&tab=calendar&sprint=sprint-1';
    rerender(<CalendarRegistry {...calendarProps('all', 'sprint-1')} />);
    await waitFor(() =>
      expect(screen.getByTestId('calendar-filter-state')).toHaveAttribute(
        'data-sprint',
        'sprint-1'
      )
    );
  });

  it('keeps sprint selection and clearing canonical on project-scoped routes', async () => {
    mockSearch = 'tab=calendar';
    const { rerender } = render(
      <CalendarRegistry {...calendarProps('project-1', 'sprint-1')} />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Select sprint two' }));
    expect(pushMock).toHaveBeenLastCalledWith(
      '/projects/ALPHA/board?tab=calendar&sprint=sprint-two'
    );
    expect(screen.getByTestId('calendar-filter-state')).toHaveAttribute(
      'data-sprint',
      'sprint-2'
    );

    fireEvent.click(screen.getByRole('button', { name: 'Clear sprint' }));
    expect(pushMock).toHaveBeenLastCalledWith(
      '/projects/ALPHA/board?tab=calendar'
    );

    mockSearch = 'tab=calendar';
    rerender(<CalendarRegistry {...calendarProps('project-1', 'sprint-2')} />);
    await waitFor(() =>
      expect(screen.getByTestId('calendar-filter-state')).toHaveAttribute(
        'data-sprint',
        'sprint-2'
      )
    );
  });
});
