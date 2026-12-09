import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from '@testing-library/react';
import type { VisibilityState } from '@tanstack/react-table';
import WorkItemsTable from '@/app/work-items/_components/work-item-table/work-items-table';
import { loadWorkItemChildrenAction } from '@/app/work-items/_components/work-item-registry/actions';
import {
  archiveWorkItem,
  purgeWorkItem,
  restoreWorkItem,
} from '@/app/work-items/_services/work-items.mutations.client';
import { getWorkItemById } from '@/app/work-items/_services/work-items.reads.client';
import type { DbWorkItem } from '@/app/work-items/_services/work-items.reads.server';
import { formatDate } from '@/app/_shared/utility';
import {
  mockPush,
  mockRefresh,
  configureNextNavigationMock,
  resetNextNavigationMock,
} from '../mocks/next-navigation';
import { userFactory } from '../factories/user.factory';
import { projectFactory } from '../factories/project.factory';
import { workItemFactory } from '../factories/workItem.factory';
import { sprintFactory } from '../factories/sprint.factory';
import { assertDebouncedSearchRedirect } from '../helpers/assert-debounced-search';
import { paginationFactory } from '../factories/pagination.factory';
import { DEFAULT_WORK_ITEM_TABLE_COLUMN_VISIBILITY } from '@/app/work-items/_helpers/work-item-table-columns-storage';

vi.mock('@/components/realtime/realtime-provider', () => ({
  useRealtime: () => ({ isUserOnline: () => false }),
}));

async function ensureFilterDialogOpen() {
  const existing = screen.queryByRole('dialog');
  if (existing) {
    return existing;
  }
  fireEvent.click(screen.getByRole('button', { name: /Open filters/i }));
  return screen.findByRole('dialog');
}

async function pickFilterFieldOption(fieldLabel: string, optionLabel: string) {
  await ensureFilterDialogOpen();
  fireEvent.click(screen.getByRole('button', { name: fieldLabel }));
  const checkbox = await screen.findByRole('checkbox', { name: optionLabel });
  fireEvent.click(checkbox);
}

async function applyFilterFieldOption(fieldLabel: string, optionLabel: string) {
  await pickFilterFieldOption(fieldLabel, optionLabel);
  fireEvent.click(screen.getByRole('button', { name: /^Okay$/i }));
}

vi.mock('next/navigation', () => import('../mocks/next-navigation'));

vi.mock(
  '@repo/ui/components/ui/dropdown-menu',
  () => import('../mocks/dropdown-menu')
);

vi.mock('@repo/ui/components/ui/sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock('@/app/work-items/_components/work-item-registry/actions', () => ({
  loadWorkItemChildrenAction: vi.fn(),
}));

vi.mock('@/app/work-items/_services/work-items.mutations.client', () => ({
  archiveWorkItem: vi.fn(),
  restoreWorkItem: vi.fn(),
  purgeWorkItem: vi.fn(),
}));

vi.mock('@/app/work-items/_services/work-items.reads.client', () => ({
  countWorkItemDescendants: vi.fn().mockResolvedValue(0),
  getWorkItemById: vi.fn(),
  listParentCandidateWorkItems: vi.fn().mockResolvedValue([]),
}));

vi.mock('@/app/work-items/_hooks/use-work-item-create-form-mode', () => ({
  useWorkItemCreateFormMode: () => 'classic' as const,
}));

vi.mock('@/app/work-items/_components/work-item-form/work-item-form', () => ({
  WorkItemForm: ({
    onClose,
    onSuccess,
    itemToEdit,
  }: {
    onClose?: () => void;
    // eslint-disable-next-line no-unused-vars -- mock signature
    onSuccess?: (workItem: DbWorkItem) => void;
    itemToEdit?: DbWorkItem | null;
  }) => (
    <div data-testid="mock-work-item-form">
      <span>
        Mock Work Item Form - {itemToEdit ? itemToEdit.title : 'Create'}
      </span>
      <button type="button" onClick={onClose}>
        Close Form
      </button>
      <button
        type="button"
        onClick={() => {
          onSuccess?.(
            itemToEdit
              ? { ...itemToEdit, title: `${itemToEdit.title} (edited)` }
              : workItemFactory.build({ title: 'Created from form' })
          );
        }}
      >
        Success Form
      </button>
    </div>
  ),
}));

async function waitForColumnsHydrated() {
  await waitFor(() => {
    expect(
      screen.queryByLabelText(/Loading work item columns/i)
    ).not.toBeInTheDocument();
  });
}

async function renderTable(
  overrides: Partial<{
    initialWorkItems: DbWorkItem[];
    initialChildrenByParentId: Record<string, DbWorkItem[]>;
    currentUserId: string | null;
    currentUserRole: string;
    tab: 'active' | 'archived';
    search: string;
    page: number;
    limit: number;
    totalCount: number;
    totalPages: number;
    projectFilter: string;
    typeFilter: string;
    assigneeFilter: string;
    listView: 'flat' | 'hierarchy';
    lockedProjectId: string;
    lockedAssigneeId: string;
    sprints: ReturnType<typeof sprintFactory.build>[];
    initialColumnVisibility: VisibilityState;
    columnVisibilityHasCookie: boolean;
  }> = {}
) {
  const projects = projectFactory.buildList(1);
  const projectMembers = userFactory.buildList(1);
  const pagination = paginationFactory.build({
    ...(overrides.page !== undefined ? { page: overrides.page } : {}),
    ...(overrides.limit !== undefined ? { limit: overrides.limit } : {}),
    ...(overrides.totalCount !== undefined
      ? { totalCount: overrides.totalCount }
      : {}),
    ...(overrides.totalPages !== undefined
      ? { totalPages: overrides.totalPages }
      : {}),
  });

  const view = render(
    <WorkItemsTable
      projects={projects}
      projectMembers={projectMembers}
      sprints={overrides.sprints ?? []}
      initialWorkItems={
        overrides.initialWorkItems ?? workItemFactory.buildList(2)
      }
      initialChildrenByParentId={overrides.initialChildrenByParentId}
      totalCount={pagination.totalCount}
      page={pagination.page}
      limit={pagination.limit}
      totalPages={pagination.totalPages}
      search={overrides.search ?? ''}
      projectFilter={overrides.projectFilter ?? ''}
      sprintFilter=""
      typeFilter={overrides.typeFilter ?? ''}
      assigneeFilter={overrides.assigneeFilter ?? ''}
      listView={overrides.listView}
      lockedProjectId={overrides.lockedProjectId}
      lockedAssigneeId={overrides.lockedAssigneeId}
      currentUserId={overrides.currentUserId}
      currentUserRole={overrides.currentUserRole}
      tab={overrides.tab}
      initialColumnVisibility={overrides.initialColumnVisibility}
      columnVisibilityHasCookie={overrides.columnVisibilityHasCookie}
    />
  );
  await waitForColumnsHydrated();
  return view;
}

function arrangeEpicWithChildStory() {
  const epic = workItemFactory.build({
    id: 'epic-1',
    type: 'Epic',
    title: 'Parent epic',
    parent_id: null,
  });
  const story = workItemFactory.build({
    id: 'story-1',
    type: 'Story',
    title: 'Child story',
    parent_id: 'epic-1',
  });
  vi.mocked(loadWorkItemChildrenAction).mockImplementation(async (parentId) =>
    parentId === 'epic-1'
      ? { ok: true, children: [story] }
      : { ok: true, children: [] }
  );
  return { epic, story };
}

describe('WorkItemsTable', () => {
  beforeEach(() => {
    resetNextNavigationMock();
    configureNextNavigationMock({
      pathname: '/work-items',
      searchParams: {},
    });
    vi.mocked(loadWorkItemChildrenAction).mockReset();
    vi.mocked(archiveWorkItem).mockReset();
    vi.mocked(restoreWorkItem).mockReset();
    vi.mocked(purgeWorkItem).mockReset();
    vi.mocked(getWorkItemById).mockReset();
    vi.mocked(getWorkItemById).mockResolvedValue(workItemFactory.build());
  });

  it('renders work item rows with core columns', async () => {
    // Arrange
    const assignee = userFactory.build({
      id: 'user-assignee',
      name: 'Gavin Belson',
    });
    const item = workItemFactory.build({
      title: 'Ship filters',
      type: 'Story',
      status: 'InProgress',
      priority: 'high',
      due_date: '2026-12-31',
      assignee_id: assignee.id,
      assignee: {
        id: assignee.id,
        name: assignee.name,
        email: assignee.email,
        profile_picture: null,
      },
    });

    // Act
    await renderTable({
      initialWorkItems: [item],
      totalCount: 1,
      totalPages: 1,
    });

    // Assert
    expect(screen.getByText('Ship filters')).toBeInTheDocument();
    expect(screen.getByText('Story')).toBeInTheDocument();
    // Status + State both show the same legacy label when no workflow.
    expect(screen.getAllByText('In Progress').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('High')).toBeInTheDocument();
    expect(screen.getByText('Gavin Belson')).toBeInTheDocument();
    expect(screen.getByText('GB')).toBeInTheDocument();
    expect(screen.getByText(formatDate('2026-12-31'))).toBeInTheDocument();
  });

  it('keeps Project column customizable in Columns dialog in All Projects mode while hiding Project filter', async () => {
    await renderTable({
      currentUserId: 'user-columns-all',
      initialWorkItems: [workItemFactory.build({ title: 'All-projects item' })],
      totalCount: 1,
      totalPages: 1,
    });

    fireEvent.click(screen.getByRole('button', { name: /Customize columns/i }));
    expect(
      screen.getByRole('checkbox', { name: /^Project$/i })
    ).toBeInTheDocument();
  });

  it('shows Labels column only after Columns dialog Save', async () => {
    await renderTable({
      currentUserId: 'user-columns',
      initialWorkItems: [
        workItemFactory.build({
          title: 'Labeled item',
          labels: ['Mobile'],
        }),
      ],
      totalCount: 1,
      totalPages: 1,
    });

    expect(
      screen.queryByRole('columnheader', { name: 'Labels' })
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Customize columns/i }));

    const labelsCheckbox = await screen.findByRole('checkbox', {
      name: /Labels/i,
    });
    fireEvent.click(labelsCheckbox);

    expect(
      screen.queryByRole('columnheader', { name: 'Labels' })
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

    expect(
      screen.getByRole('columnheader', { name: 'Labels' })
    ).toBeInTheDocument();
    expect(screen.getAllByText('Mobile').length).toBeGreaterThanOrEqual(1);
  });

  it('keeps Title required in the Columns dialog', async () => {
    await renderTable({ currentUserId: 'user-columns' });

    fireEvent.click(screen.getByRole('button', { name: /Customize columns/i }));

    const titleCheckbox = await screen.findByRole('checkbox', {
      name: /Title/i,
    });
    expect(titleCheckbox).toBeDisabled();
    expect(titleCheckbox).toBeChecked();

    const actionsCheckbox = screen.getByRole('checkbox', {
      name: /Actions/i,
    });
    expect(actionsCheckbox).not.toBeDisabled();
  });

  it('shows Overdue pill for past due dates when status is not Done', async () => {
    const item = workItemFactory.build({
      title: 'Late story',
      status: 'InProgress',
      due_date: '2026-07-31',
    });

    await renderTable({
      initialWorkItems: [item],
      totalCount: 1,
      totalPages: 1,
    });

    const overdue = screen.getByText('Overdue');
    expect(overdue).toBeInTheDocument();
    expect(overdue.closest('[title]')).toHaveAttribute(
      'title',
      formatDate('2026-07-31')
    );
  });

  it('keeps plain due date for Done work items even when past due', async () => {
    const item = workItemFactory.build({
      title: 'Finished late',
      status: 'Done',
      due_date: '2026-07-31',
    });

    await renderTable({
      initialWorkItems: [item],
      totalCount: 1,
      totalPages: 1,
    });

    expect(screen.queryByText('Overdue')).not.toBeInTheDocument();
    expect(screen.getByText(formatDate('2026-07-31'))).toBeInTheDocument();
  });

  it('shows You badge when assignee is the current user', async () => {
    // Arrange
    const currentUser = userFactory.build({ id: 'current-user' });
    const item = workItemFactory.build({
      assignee_id: currentUser.id,
      assignee: {
        id: currentUser.id,
        name: currentUser.name,
        email: currentUser.email,
      },
    });

    // Act
    await renderTable({
      initialWorkItems: [item],
      currentUserId: currentUser.id,
      totalCount: 1,
      totalPages: 1,
    });

    // Assert
    expect(screen.getByText('You')).toBeInTheDocument();
    expect(screen.getByText(currentUser.name)).toBeInTheDocument();
  });

  it('omits avatar when work item is unassigned', async () => {
    // Arrange
    const item = workItemFactory.build({
      assignee_id: null,
      assignee: null,
    });

    // Act
    await renderTable({
      initialWorkItems: [item],
      totalCount: 1,
      totalPages: 1,
    });

    // Assert
    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('shows empty state when there are no work items', async () => {
    // Arrange / Act
    await renderTable({
      initialWorkItems: [],
      totalCount: 0,
      totalPages: 0,
    });

    // Assert
    expect(
      screen.getByText(/No available work items were found/i)
    ).toBeInTheDocument();
  });

  it('debounces search and navigates with search query', async () => {
    // Arrange
    await renderTable();

    // Act / Assert
    await assertDebouncedSearchRedirect({
      searchInput: screen.getByPlaceholderText(/Search work items/i),
      value: 'filters',
      expectedPath: '/work-items?search=filters&page=1',
      mockPush,
    });
  });

  it('navigates when pagination page or limit changes', async () => {
    // Arrange
    await renderTable({
      page: 2,
      limit: 5,
      totalCount: 12,
      totalPages: 3,
    });

    // Act — rows per page
    const limitSelect = screen.getByRole('combobox', {
      name: /Rows per page/i,
    });
    fireEvent.click(limitSelect);
    fireEvent.click(screen.getByRole('option', { name: '20' }));

    // Assert
    expect(mockPush).toHaveBeenCalledWith('/work-items?page=1&limit=20');

    // Act — page button
    fireEvent.click(screen.getByRole('button', { name: '1' }));

    // Assert
    expect(mockPush).toHaveBeenCalledWith('/work-items?page=1&limit=5');
  });

  it('navigates when work type or assignee filters change within active project', async () => {
    // Arrange
    const projects = projectFactory.buildList(1);
    const projectMembers = userFactory.buildList(1);
    const projectId = projects[0]!.id;
    const projectKey = projects[0]!.key;
    const assigneeId = projectMembers[0]!.id;
    render(
      <WorkItemsTable
        projects={projects}
        projectMembers={projectMembers}
        sprints={[]}
        initialWorkItems={workItemFactory.buildList(1)}
        totalCount={1}
        page={1}
        limit={10}
        totalPages={1}
        search=""
        projectFilter={projectId}
        sprintFilter=""
        typeFilter=""
        assigneeFilter=""
      />
    );
    await waitForColumnsHydrated();

    // Act — type selection alone does not navigate; Project filter is controlled globally
    await pickFilterFieldOption('Work type', 'Task');
    expect(screen.queryByRole('button', { name: /^Project$/i })).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();

    // Act — Okay applies staged filters while keeping project in path mask
    fireEvent.click(screen.getByRole('button', { name: /^Okay$/i }));

    // Assert
    expect(mockPush).toHaveBeenCalledWith(
      `/projects/${projectKey}/work-items?type=Task&page=1`
    );

    // Act — assignee
    mockPush.mockClear();
    await applyFilterFieldOption('Assignee', projectMembers[0]!.name);

    // Assert
    expect(mockPush).toHaveBeenCalledWith(
      `/projects/${projectKey}/work-items?type=Task&assignee=${assigneeId}&page=1`
    );
  });

  it('discards staged filters when Close is clicked', async () => {
    // Arrange
    const projects = projectFactory.buildList(1);
    render(
      <WorkItemsTable
        projects={projects}
        projectMembers={userFactory.buildList(1)}
        sprints={[]}
        initialWorkItems={workItemFactory.buildList(1)}
        totalCount={1}
        page={1}
        limit={10}
        totalPages={1}
        search=""
        projectFilter=""
        sprintFilter=""
        typeFilter=""
        assigneeFilter=""
      />
    );

    // Act
    await pickFilterFieldOption('Work type', 'Task');
    const footerClose = screen
      .getAllByRole('button', { name: /^Close$/i })
      .find((button) => !button.querySelector('svg'));
    fireEvent.click(footerClose!);

    // Assert
    expect(mockPush).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens create and edit dialogs with the mocked form', async () => {
    // Arrange
    const item = workItemFactory.build({ title: 'Editable item' });
    vi.mocked(getWorkItemById).mockResolvedValue(item);
    await renderTable({
      initialWorkItems: [item],
      totalCount: 1,
      totalPages: 1,
    });

    // Act — create
    fireEvent.click(screen.getByRole('button', { name: /Add Work-Item/i }));

    // Assert — create (dialog portal + detail-ready can be async)
    expect(await screen.findByText(/Create Work Item/i)).toBeInTheDocument();
    expect(await screen.findByTestId('mock-work-item-form')).toHaveTextContent(
      'Create'
    );

    // Act — close then edit
    fireEvent.click(screen.getByRole('button', { name: /Close Form/i }));
    await waitFor(() => {
      expect(
        screen.queryByTestId('mock-work-item-form')
      ).not.toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Open menu/i }));
    fireEvent.click(screen.getByRole('button', { name: /Edit/i }));

    // Assert — edit (dialog fetches full detail including description)
    await waitFor(() => {
      expect(getWorkItemById).toHaveBeenCalledWith(item.id);
    });
    expect(await screen.findByText(/Edit Work Item/i)).toBeInTheDocument();
    expect(await screen.findByTestId('mock-work-item-form')).toHaveTextContent(
      'Editable item'
    );

    // Act — edit success syncs the row locally (no RSC refresh)
    fireEvent.click(screen.getByRole('button', { name: /Success Form/i }));

    // Assert
    expect(mockRefresh).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(
        screen.queryByTestId('mock-work-item-form')
      ).not.toBeInTheDocument();
    });
    expect(screen.getByText(/Editable item \(edited\)/i)).toBeInTheDocument();
  });

  it('refreshes the registry after create success', async () => {
    await renderTable({
      initialWorkItems: [],
      totalCount: 0,
      totalPages: 1,
    });

    fireEvent.click(screen.getByRole('button', { name: /Add Work-Item/i }));
    expect(await screen.findByTestId('mock-work-item-form')).toHaveTextContent(
      'Create'
    );
    fireEvent.click(screen.getByRole('button', { name: /Success Form/i }));

    expect(mockRefresh).toHaveBeenCalled();
  });

  it('shows clear filters when URL has filters and clears them', async () => {
    // Arrange
    configureNextNavigationMock({
      pathname: '/work-items',
      searchParams: { search: 'ship', type: 'Task' },
    });
    await renderTable({ search: 'ship', typeFilter: 'Task' });

    // Assert — visible when filters are in the URL
    expect(
      screen.getByRole('button', { name: /Clear filters/i })
    ).toBeInTheDocument();

    // Act
    fireEvent.click(screen.getByRole('button', { name: /Clear filters/i }));

    // Assert — drops filter params (resets to page 1 on the registry root)
    expect(mockPush).toHaveBeenCalledWith('/projects/all/work-items?page=1');
  });

  it('hides clear filters when URL has no filter params', async () => {
    // Arrange / Act
    await renderTable();

    // Assert
    expect(
      screen.queryByRole('button', { name: /Clear filters/i })
    ).not.toBeInTheDocument();
  });

  it('navigates to hierarchy view when Hierarchy is selected', async () => {
    // Arrange
    await renderTable();

    // Act
    fireEvent.click(screen.getByRole('button', { name: /^Hierarchy$/i }));

    // Assert
    expect(mockPush).toHaveBeenCalledWith('/work-items?view=hierarchy&page=1');
  });

  it('expands a root row and shows lazy-loaded children', async () => {
    // Arrange
    const { epic } = arrangeEpicWithChildStory();

    await renderTable({
      initialWorkItems: [epic],
      listView: 'hierarchy',
      totalCount: 1,
      totalPages: 1,
    });

    // Act
    fireEvent.click(screen.getByRole('button', { name: /Expand subtasks/i }));

    // Assert
    await waitFor(() => {
      expect(loadWorkItemChildrenAction).toHaveBeenCalledWith('epic-1');
      expect(screen.getByText('Child story')).toBeInTheDocument();
    });

    // Act — collapse
    fireEvent.click(screen.getByRole('button', { name: /Collapse subtasks/i }));

    // Assert
    await waitFor(() => {
      expect(screen.queryByText('Child story')).not.toBeInTheDocument();
    });
  });

  it('expands from SSR-packed children without a network fetch', async () => {
    const { epic, story } = arrangeEpicWithChildStory();

    await renderTable({
      initialWorkItems: [epic],
      initialChildrenByParentId: { 'epic-1': [story] },
      listView: 'hierarchy',
      totalCount: 1,
      totalPages: 1,
    });

    fireEvent.click(screen.getByRole('button', { name: /Expand subtasks/i }));

    await waitFor(() => {
      expect(screen.getByText('Child story')).toBeInTheDocument();
    });
    expect(loadWorkItemChildrenAction).not.toHaveBeenCalled();
  });

  it('shows an error and re-collapses the row when child loading fails', async () => {
    // Arrange
    const epic = workItemFactory.build({
      id: 'epic-1',
      type: 'Epic',
      title: 'Parent epic',
      parent_id: null,
    });
    vi.mocked(loadWorkItemChildrenAction).mockResolvedValue({
      ok: false,
      error: "You're not a member of this project.",
    });

    await renderTable({
      initialWorkItems: [epic],
      listView: 'hierarchy',
      totalCount: 1,
      totalPages: 1,
    });

    // Act
    fireEvent.click(screen.getByRole('button', { name: /Expand subtasks/i }));

    // Assert
    expect(
      await screen.findByText("You're not a member of this project.")
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Expand subtasks/i })
      ).toBeInTheDocument();
    });
  });

  it('switches to the archived tab via the toolbar', async () => {
    await renderTable({
      totalCount: 1,
      totalPages: 1,
      currentUserRole: 'manager',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Archived' }));

    expect(mockPush).toHaveBeenCalledWith(
      '/work-items?recordStatus=archived&page=1'
    );
  });

  it('keeps project details tab=work-items when opening archived work items', async () => {
    configureNextNavigationMock({
      pathname: '/projects/proj-1',
      searchParams: { tab: 'work-items' },
    });

    await renderTable({
      totalCount: 1,
      totalPages: 1,
      lockedProjectId: 'proj-1',
      projectFilter: 'proj-1',
      currentUserRole: 'manager',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Archived' }));

    expect(mockPush).toHaveBeenCalledWith(
      '/projects/proj-1?tab=work-items&recordStatus=archived&page=1'
    );
  });

  it('hides Active/Archived tabs for members outside My Work', async () => {
    await renderTable({
      totalCount: 1,
      totalPages: 1,
      currentUserRole: 'member',
    });

    expect(
      screen.queryByRole('button', { name: 'Archived' })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Active' })
    ).not.toBeInTheDocument();
  });

  it('keeps Active/Archived tabs for members on My Work', async () => {
    await renderTable({
      totalCount: 1,
      totalPages: 1,
      currentUserRole: 'member',
      lockedAssigneeId: 'user-1',
    });

    expect(
      screen.getByRole('button', { name: 'Archived' })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Active' })).toBeInTheDocument();
  });

  it('archives a work item after confirmation', async () => {
    const item = workItemFactory.build({
      id: 'wi-archive',
      title: 'Archive me',
      updated_at: '2026-08-01T00:00:00Z',
    });
    vi.mocked(archiveWorkItem).mockResolvedValue({
      accepted: true,
      message:
        'Work item archive started. You’ll be notified when it finishes.',
      correlationId: 'corr-archive-1',
    });

    await renderTable({
      initialWorkItems: [item],
      currentUserId: 'user-1',
      currentUserRole: 'member',
      tab: 'active',
      totalCount: 1,
      totalPages: 1,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Archive' }));

    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Archive',
      })
    );

    await waitFor(() => {
      expect(archiveWorkItem).toHaveBeenCalledWith(
        'wi-archive',
        '2026-08-01T00:00:00Z'
      );
      expect(mockRefresh).toHaveBeenCalled();
    });
  });

  it('restores from the archived tab without a confirm dialog when it has no parent', async () => {
    const item = workItemFactory.build({
      id: 'wi-restore',
      title: 'Restore me',
      record_status: 'archived',
      parent_id: null,
      updated_at: '2026-08-01T00:00:00Z',
    });
    vi.mocked(restoreWorkItem).mockResolvedValue(
      workItemFactory.build({
        ...item,
        record_status: 'active',
      })
    );

    await renderTable({
      initialWorkItems: [item],
      currentUserId: 'user-1',
      currentUserRole: 'member',
      tab: 'archived',
      totalCount: 1,
      totalPages: 1,
    });

    expect(
      screen.queryByRole('button', { name: /Add Work-Item/i })
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));

    await waitFor(() => {
      expect(restoreWorkItem).toHaveBeenCalledWith(
        'wi-restore',
        '2026-08-01T00:00:00Z'
      );
      expect(mockRefresh).toHaveBeenCalled();
    });
  });

  it('warns before restoring a child that will unlink from its parent', async () => {
    const item = workItemFactory.build({
      id: 'wi-restore-child',
      title: 'Restore child',
      record_status: 'archived',
      parent_id: 'wi-parent',
      updated_at: '2026-08-01T00:00:00Z',
    });
    vi.mocked(restoreWorkItem).mockResolvedValue(
      workItemFactory.build({
        ...item,
        record_status: 'active',
        parent_id: null,
      })
    );

    await renderTable({
      initialWorkItems: [item],
      currentUserId: 'user-1',
      currentUserRole: 'member',
      tab: 'archived',
      totalCount: 1,
      totalPages: 1,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));

    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent(/unlink this work item from its parent/i);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Restore' }));

    await waitFor(() => {
      expect(restoreWorkItem).toHaveBeenCalledWith(
        'wi-restore-child',
        '2026-08-01T00:00:00Z'
      );
      expect(mockRefresh).toHaveBeenCalled();
    });
  });

  it('purges an archived work item when the actor is admin', async () => {
    const item = workItemFactory.build({
      id: 'wi-purge',
      title: 'Purge me',
      record_status: 'archived',
      parent_id: null,
    });
    vi.mocked(purgeWorkItem).mockResolvedValue({
      accepted: true,
      message:
        'Work item permanent delete started. You’ll be notified when it finishes.',
      correlationId: 'corr-purge-1',
    });

    await renderTable({
      initialWorkItems: [item],
      currentUserId: 'user-admin',
      currentUserRole: 'admin',
      tab: 'archived',
      totalCount: 1,
      totalPages: 1,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Purge' }));

    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Delete permanently',
      })
    );

    await waitFor(() => {
      expect(purgeWorkItem).toHaveBeenCalledWith('wi-purge');
      expect(mockRefresh).toHaveBeenCalled();
    });
  });

  it('warns that purging a child unlinks it from its parent', async () => {
    const item = workItemFactory.build({
      id: 'wi-purge-child',
      title: 'Purge child',
      record_status: 'archived',
      parent_id: 'wi-parent',
    });
    vi.mocked(purgeWorkItem).mockResolvedValue({
      accepted: true,
      message:
        'Work item permanent delete started. You’ll be notified when it finishes.',
      correlationId: 'corr-purge-2',
    });

    await renderTable({
      initialWorkItems: [item],
      currentUserId: 'user-admin',
      currentUserRole: 'admin',
      tab: 'archived',
      totalCount: 1,
      totalPages: 1,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Purge' }));

    expect(screen.getByRole('alertdialog')).toHaveTextContent(
      /unlinks it from its parent/i
    );

    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Delete permanently',
      })
    );

    await waitFor(() => {
      expect(purgeWorkItem).toHaveBeenCalledWith('wi-purge-child');
    });
  });

  describe('Project and Sprint relation badges', () => {
    const sprint = sprintFactory.build({
      id: 'sprint-alpha',
      name: 'Sprint Alpha',
    });
    const itemWithSprint = workItemFactory.build({
      id: 'wi-sprint-link',
      title: 'Item with sprint',
      sprint_id: sprint.id,
      project_id: 'proj-1',
    });
    const columnsWithRelations: VisibilityState = {
      ...DEFAULT_WORK_ITEM_TABLE_COLUMN_VISIBILITY,
      project: true,
      sprint: true,
    };

    it('links Sprint badge to summary report for managers', async () => {
      await renderTable({
        initialWorkItems: [itemWithSprint],
        sprints: [sprint],
        currentUserRole: 'manager',
        initialColumnVisibility: columnsWithRelations,
        columnVisibilityHasCookie: true,
        totalCount: 1,
        totalPages: 1,
      });

      const sprintLink = screen.getByRole('link', {
        name: /Open Sprint Alpha in a new tab/i,
      });
      expect(sprintLink).toHaveAttribute(
        'href',
        '/projects/P01/sprints/sprint-1/summary-report'
      );
    });

    it('does not link Sprint badge for members', async () => {
      await renderTable({
        initialWorkItems: [itemWithSprint],
        sprints: [sprint],
        currentUserRole: 'member',
        initialColumnVisibility: columnsWithRelations,
        columnVisibilityHasCookie: true,
        totalCount: 1,
        totalPages: 1,
      });

      expect(screen.getByText('Sprint Alpha')).toBeInTheDocument();
      expect(
        screen.queryByRole('link', {
          name: /Open Sprint Alpha in a new tab/i,
        })
      ).not.toBeInTheDocument();
    });
  });
});
