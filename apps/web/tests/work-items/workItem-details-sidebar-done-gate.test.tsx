import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import WorkItemSidebar from '@/app/work-items/_components/work-item-details/work-item-details-sidebar';
import { DEFAULT_WORK_ITEM_DETAILS_PREFERENCES } from '@/app/work-items/_helpers/work-item-details-preferences';
import { workItemFactory } from '../factories/workItem.factory';
import type { DbWorkItem } from '@/app/work-items/_services/work-items.reads.server';
import {
  type WorkItemStatus,
  WorkItemGithubConfigStatusEnum,
  WORK_ITEM_GITHUB_STATUS_MESSAGES,
  UserRoleEnum,
} from '@repo/types';
import { linkPR } from '@/app/work-items/_services/work-items.mutations.client';
import { getLinkedPRs } from '@/app/work-items/_services/work-items.reads.client';
import { mockPush, resetNextNavigationMock } from '../mocks/next-navigation';

const { isUserOnlineMock } = vi.hoisted(() => ({
  isUserOnlineMock: vi.fn((userId: string) => userId.startsWith('online-')),
}));

vi.mock('@/components/realtime/realtime-provider', () => ({
  useRealtime: () => ({ isUserOnline: isUserOnlineMock }),
}));

vi.mock('next/navigation', () => import('../mocks/next-navigation'));

vi.mock(
  '@repo/ui/components/ui/dropdown-menu',
  () => import('../mocks/dropdown-menu')
);

vi.mock('@repo/ui/components/ui/sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock(
  '@/app/work-items/_components/work-item-details/work-item-field-patch-dialog',
  async () => {
    const actual = await vi.importActual<
      typeof import('@/app/work-items/_components/work-item-details/work-item-field-patch-dialog')
    >(
      '@/app/work-items/_components/work-item-details/work-item-field-patch-dialog'
    );
    return {
      ...actual,
      WorkItemFieldPatchDialog: ({
        open,
        fieldConfig,
      }: {
        open: boolean;
        fieldConfig: { title: string };
      }) =>
        open ? (
          <div data-testid="field-patch-dialog">{fieldConfig.title}</div>
        ) : null,
    };
  }
);

vi.mock('@/app/work-items/_components/work-item-time-tracking', () => ({
  WorkItemTimeTracking: () => <div data-testid="time-tracking" />,
}));

vi.mock('@/app/work-items/_services/work-items.reads.client', () => ({
  getLinkedPRs: vi.fn().mockResolvedValue({
    prs: [
      {
        id: 'pr-1',
        pr_number: 1,
        pr_title: 'PR Title',
        pr_url: 'https://github.com/owner/repo/pull/1',
        status: 'open',
        branch_name: 'feature/branch',
        commits: [
          {
            sha: 'sha-1',
            message: 'commit msg',
            author: 'Carol',
            date: 'yesterday',
          },
        ],
      },
    ],
    githubRepo: 'owner/repo',
  }),
}));

vi.mock('@/app/work-items/_services/work-items.mutations.client', () => ({
  linkPR: vi.fn(),
  unlinkPR: vi.fn(),
}));

type RenderSidebarOptions = {
  readonly workItem?: DbWorkItem;
  readonly childStatuses?: readonly WorkItemStatus[];
  readonly moreFieldsOpen?: boolean;
  // eslint-disable-next-line no-unused-vars -- open-change callback signature
  readonly setMoreFieldsOpen?: (open: boolean) => void;
  readonly currentUserRole?: string | null;
  readonly readOnly?: boolean;
};

function renderSidebar({
  workItem = workItemFactory.build({ status: 'InProgress' }),
  childStatuses = [],
  moreFieldsOpen = false,
  setMoreFieldsOpen = vi.fn(),
  currentUserRole = UserRoleEnum.admin,
  readOnly = false,
}: RenderSidebarOptions = {}) {
  return render(
    <WorkItemSidebar
      workItem={workItem}
      childStatuses={childStatuses}
      detailsOpen
      setDetailsOpen={vi.fn()}
      moreFieldsOpen={moreFieldsOpen}
      setMoreFieldsOpen={setMoreFieldsOpen}
      preferences={DEFAULT_WORK_ITEM_DETAILS_PREFERENCES}
      onPreferencesChange={vi.fn()}
      onWorkItemPatched={vi.fn()}
      currentUserRole={currentUserRole}
      readOnly={readOnly}
    />
  );
}

describe('WorkItemSidebar presence', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows presence for an online assignee but not an offline reporter', () => {
    renderSidebar({
      workItem: workItemFactory.build({
        assignee_id: 'online-assignee-id',
        assignee: {
          id: 'online-assignee-id',
          name: 'Online Assignee',
          email: 'online-assignee@example.com',
          profile_picture: null,
        },
        reporter_id: 'offline-reporter-id',
        reporter: {
          id: 'offline-reporter-id',
          name: 'Offline Reporter',
          email: 'offline-reporter@example.com',
          profile_picture: null,
        },
      }),
    });

    expect(isUserOnlineMock).toHaveBeenCalledWith('online-assignee-id');
    expect(isUserOnlineMock).toHaveBeenCalledWith('offline-reporter-id');
    expect(
      within(screen.getByTitle('Online Assignee')).getByLabelText('Online')
    ).toBeInTheDocument();
    expect(
      within(screen.getByTitle('Offline Reporter')).queryByLabelText('Online')
    ).not.toBeInTheDocument();
  });

  it('shows presence for an online reporter but not an offline assignee', () => {
    renderSidebar({
      workItem: workItemFactory.build({
        assignee_id: 'offline-assignee-id',
        assignee: {
          id: 'offline-assignee-id',
          name: 'Offline Assignee',
          email: 'offline-assignee@example.com',
          profile_picture: null,
        },
        reporter_id: 'online-reporter-id',
        reporter: {
          id: 'online-reporter-id',
          name: 'Online Reporter',
          email: 'online-reporter@example.com',
          profile_picture: null,
        },
      }),
    });

    expect(isUserOnlineMock).toHaveBeenCalledWith('offline-assignee-id');
    expect(isUserOnlineMock).toHaveBeenCalledWith('online-reporter-id');
    expect(
      within(screen.getByTitle('Offline Assignee')).queryByLabelText('Online')
    ).not.toBeInTheDocument();
    expect(
      within(screen.getByTitle('Online Reporter')).getByLabelText('Online')
    ).toBeInTheDocument();
  });

  it('keeps null users unassigned without checking their presence', () => {
    renderSidebar({
      workItem: workItemFactory.build({
        assignee_id: null,
        assignee: null,
        reporter_id: null,
        reporter: null,
      }),
    });

    expect(isUserOnlineMock).not.toHaveBeenCalled();
    expect(screen.getAllByText('?')).toHaveLength(2);
    expect(screen.getAllByText('Unassigned')).toHaveLength(2);
  });
});

describe('WorkItemSidebar Done gate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetNextNavigationMock();
  });

  it('shows acknowledgment when selecting Done with incomplete subtasks', () => {
    // Arrange
    renderSidebar({
      workItem: workItemFactory.build({ status: 'InProgress' }),
      childStatuses: ['Done', 'InProgress'],
    });

    // Act
    fireEvent.click(screen.getByRole('button', { name: /^Done$/i }));

    // Assert
    expect(screen.getByText('Cannot mark as Done')).toBeInTheDocument();
    expect(
      screen.getByText(/1 subtask is still incomplete/i)
    ).toBeInTheDocument();
    expect(screen.queryByTestId('field-patch-dialog')).not.toBeInTheDocument();
  });

  it('opens status confirm when selecting Done and all subtasks are Done', () => {
    // Arrange
    renderSidebar({
      workItem: workItemFactory.build({ status: 'InProgress' }),
      childStatuses: ['Done', 'Done'],
    });

    // Act
    fireEvent.click(screen.getByRole('button', { name: /^Done$/i }));

    // Assert
    expect(screen.queryByText('Cannot mark as Done')).not.toBeInTheDocument();
    expect(screen.getByTestId('field-patch-dialog')).toHaveTextContent(
      'Change Status'
    );
  });

  it('allows Done when there are no subtasks', () => {
    // Arrange
    renderSidebar({
      workItem: workItemFactory.build({ status: 'ToDo' }),
      childStatuses: [],
    });

    // Act
    fireEvent.click(screen.getByRole('button', { name: /^Done$/i }));

    // Assert
    expect(screen.queryByText('Cannot mark as Done')).not.toBeInTheDocument();
    expect(screen.getByTestId('field-patch-dialog')).toHaveTextContent(
      'Change Status'
    );
  });
});

describe('WorkItemSidebar sections', () => {
  it('renders Development between Details and More fields with mock criteria', async () => {
    // Arrange
    renderSidebar();

    // Assert — section order + mock content lives under Development
    const details = screen.getByRole('button', { name: /^Details/i });
    const development = screen.getByRole('button', { name: /^Development/i });
    const moreFields = screen.getByRole('button', { name: /^More fields/i });

    expect(
      details.compareDocumentPosition(development) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(
      development.compareDocumentPosition(moreFields) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    expect(await screen.findByText('1 branch')).toBeInTheDocument();
    expect(screen.getByText('1 pull request')).toBeInTheDocument();
    expect(screen.getByText('Production')).toBeInTheDocument();
  });

  it('notifies parent when More fields is toggled', () => {
    // Arrange
    const setMoreFieldsOpen = vi.fn();
    renderSidebar({
      workItem: workItemFactory.build(),
      setMoreFieldsOpen,
    });

    // Act
    fireEvent.click(screen.getByRole('button', { name: /^More fields/i }));

    // Assert
    expect(setMoreFieldsOpen).toHaveBeenCalledWith(true);
  });
});

describe('WorkItemSidebar Link PR', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows validation error when linking PR from a mismatched repository', async () => {
    renderSidebar();
    await screen.findByText('1 pull request');

    // Expand PRs section
    const prToggle = await screen.findByText(/1 pull request/i);
    fireEvent.click(prToggle);

    // Open the dialog
    const linkButton = await screen.findByRole('button', {
      name: /link pull request/i,
    });
    fireEvent.click(linkButton);

    // Verify dialog is open
    const input = screen.getByPlaceholderText(
      'https://github.com/owner/repo/pull/123'
    );
    expect(input).toBeInTheDocument();

    // Enter a mismatched PR URL
    fireEvent.change(input, {
      target: {
        value: 'https://github.com/mismatch-owner/mismatch-repo/pull/123',
      },
    });

    // Submit form
    const form = input.closest('form');
    fireEvent.submit(form!);

    // Assert validation error message is shown
    expect(
      await screen.findByText(
        /PR does not belong to the project's configured GitHub repository/i
      )
    ).toBeInTheDocument();

    // Verify linkPR was not called
    expect(linkPR).not.toHaveBeenCalled();
  });

  it('shows validation error when linking an invalid PR URL format', async () => {
    renderSidebar();
    await screen.findByText('1 pull request');

    // Expand PRs section
    const prToggle = await screen.findByText(/1 pull request/i);
    fireEvent.click(prToggle);

    // Open the dialog
    const linkButton = await screen.findByRole('button', {
      name: /link pull request/i,
    });
    fireEvent.click(linkButton);

    const input = screen.getByPlaceholderText(
      'https://github.com/owner/repo/pull/123'
    );
    fireEvent.change(input, {
      target: { value: 'https://github.com/invalid-url' },
    });

    const form = input.closest('form');
    fireEvent.submit(form!);

    expect(
      await screen.findByText(/Invalid GitHub PR URL/i)
    ).toBeInTheDocument();

    expect(linkPR).not.toHaveBeenCalled();
  });

  it('successfully calls linkPR and closes dialog on valid PR URL', async () => {
    renderSidebar();
    await screen.findByText('1 pull request');

    // Expand PRs section
    const prToggle = await screen.findByText(/1 pull request/i);
    fireEvent.click(prToggle);

    // Open the dialog
    const linkButton = await screen.findByRole('button', {
      name: /link pull request/i,
    });
    fireEvent.click(linkButton);

    const input = screen.getByPlaceholderText(
      'https://github.com/owner/repo/pull/123'
    );
    // Set to match 'owner/repo' which is mocked
    fireEvent.change(input, {
      target: { value: 'https://github.com/owner/repo/pull/123' },
    });

    const form = input.closest('form');
    fireEvent.submit(form!);

    expect(linkPR).toHaveBeenCalledWith(
      expect.any(String),
      'https://github.com/owner/repo/pull/123'
    );
  });
});

describe('WorkItemSidebar GitHub Integration & Role Restrictions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetNextNavigationMock();
  });

  it('displays missing configuration message and enables Update Connection for manager', async () => {
    vi.mocked(getLinkedPRs).mockResolvedValueOnce({
      prs: [],
      githubRepo: null,
      status: WorkItemGithubConfigStatusEnum.missing,
      message:
        WORK_ITEM_GITHUB_STATUS_MESSAGES[
          WorkItemGithubConfigStatusEnum.missing
        ],
    });

    renderSidebar({ currentUserRole: UserRoleEnum.manager });

    expect(
      await screen.findByText(
        WORK_ITEM_GITHUB_STATUS_MESSAGES[WorkItemGithubConfigStatusEnum.missing]
      )
    ).toBeInTheDocument();

    const updateBtn = screen.getByRole('button', {
      name: /update connection/i,
    });
    expect(updateBtn).not.toBeDisabled();

    fireEvent.click(updateBtn);
    expect(mockPush).toHaveBeenCalledWith(
      '/projects/proj-1/details/integrations'
    );
  });

  it('displays stale configuration message and navigates on click for admin', async () => {
    vi.mocked(getLinkedPRs).mockResolvedValueOnce({
      prs: [],
      githubRepo: 'owner/repo',
      status: WorkItemGithubConfigStatusEnum.stale,
      message:
        WORK_ITEM_GITHUB_STATUS_MESSAGES[WorkItemGithubConfigStatusEnum.stale],
    });

    renderSidebar({ currentUserRole: UserRoleEnum.admin });

    expect(
      await screen.findByText(
        WORK_ITEM_GITHUB_STATUS_MESSAGES[WorkItemGithubConfigStatusEnum.stale]
      )
    ).toBeInTheDocument();

    const updateBtn = screen.getByRole('button', {
      name: /update connection/i,
    });
    expect(updateBtn).not.toBeDisabled();

    fireEvent.click(updateBtn);
    expect(mockPush).toHaveBeenCalledWith(
      '/projects/proj-1/details/integrations'
    );
  });

  it('displays invalid configuration message', async () => {
    vi.mocked(getLinkedPRs).mockResolvedValueOnce({
      prs: [],
      githubRepo: 'owner/repo',
      status: WorkItemGithubConfigStatusEnum.invalid,
      message:
        WORK_ITEM_GITHUB_STATUS_MESSAGES[
          WorkItemGithubConfigStatusEnum.invalid
        ],
    });

    renderSidebar({ currentUserRole: UserRoleEnum.admin });

    expect(
      await screen.findByText(
        WORK_ITEM_GITHUB_STATUS_MESSAGES[WorkItemGithubConfigStatusEnum.invalid]
      )
    ).toBeInTheDocument();

    const updateBtn = screen.getByRole('button', {
      name: /update connection/i,
    });
    expect(updateBtn).toBeInTheDocument();
  });

  it('restricts Member role from updating GitHub connection', async () => {
    vi.mocked(getLinkedPRs).mockResolvedValueOnce({
      prs: [],
      githubRepo: null,
      status: WorkItemGithubConfigStatusEnum.missing,
      message:
        WORK_ITEM_GITHUB_STATUS_MESSAGES[
          WorkItemGithubConfigStatusEnum.missing
        ],
    });

    renderSidebar({ currentUserRole: UserRoleEnum.member });

    expect(
      await screen.findByText(
        WORK_ITEM_GITHUB_STATUS_MESSAGES[WorkItemGithubConfigStatusEnum.missing]
      )
    ).toBeInTheDocument();

    const updateBtn = screen.getByRole('button', {
      name: /update connection/i,
    });
    expect(updateBtn).toBeDisabled();

    fireEvent.click(updateBtn);
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('does not render Update Connection button when readOnly is true', async () => {
    vi.mocked(getLinkedPRs).mockResolvedValueOnce({
      prs: [],
      githubRepo: null,
      status: WorkItemGithubConfigStatusEnum.missing,
      message:
        WORK_ITEM_GITHUB_STATUS_MESSAGES[
          WorkItemGithubConfigStatusEnum.missing
        ],
    });

    renderSidebar({ currentUserRole: UserRoleEnum.admin, readOnly: true });

    expect(
      await screen.findByText(
        WORK_ITEM_GITHUB_STATUS_MESSAGES[WorkItemGithubConfigStatusEnum.missing]
      )
    ).toBeInTheDocument();

    expect(
      screen.queryByRole('button', { name: /update connection/i })
    ).not.toBeInTheDocument();
  });
});
