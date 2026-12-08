import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from '@testing-library/react';
import WorkItemDetails from '@/app/work-items/_components/work-item-details/work-item-details';
import {
  mockRefresh,
  configureNextNavigationMock,
  resetNextNavigationMock,
} from '../mocks/next-navigation';
import { projectFactory } from '../factories/project.factory';
import { workItemFactory } from '../factories/workItem.factory';
import { userFactory } from '../factories/user.factory';

/* eslint-disable no-unused-vars -- callback signature */
type IsUserOnline = (userId: string) => boolean;
/* eslint-enable no-unused-vars */

const { isUserOnlineMock, integrationSummaryRequestMock } = vi.hoisted(() => ({
  isUserOnlineMock: vi.fn<IsUserOnline>().mockReturnValue(false),
  integrationSummaryRequestMock: vi.fn(),
}));

vi.mock('@/components/realtime/realtime-provider', () => ({
  useRealtime: () => ({ isUserOnline: isUserOnlineMock }),
}));

vi.mock(
  '@/app/projects/_services/projects.integrations-summary.client',
  () => ({
    getProjectIntegrationsSummary: integrationSummaryRequestMock,
  })
);

vi.mock('@/lib/supabase/client', () => {
  const mockRealtimeChannel = {
    on: vi.fn().mockReturnThis(),
    subscribe: vi.fn(),
  };
  return {
    createClient: vi.fn(() => ({
      channel: vi.fn(() => mockRealtimeChannel),
      removeChannel: vi.fn(),
    })),
  };
});

vi.mock('next/navigation', () => import('../mocks/next-navigation'));

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: React.ReactNode;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock('@repo/ui/components/ui/sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('@/app/work-items/_components/work-item-path-breadcrumb', () => ({
  WorkItemPathBreadcrumb: () => <div data-testid="path-breadcrumb" />,
}));

vi.mock(
  '@/app/work-items/_components/work-item-details/work-item-title-editor',
  () => ({
    WorkItemTitleEditor: ({
      title,
      readOnly,
    }: {
      title: string;
      readOnly?: boolean;
    }) => (
      <div>
        <h1>{title}</h1>
        {readOnly ? null : (
          <button type="button" aria-label="Edit title">
            Edit title
          </button>
        )}
      </div>
    ),
  })
);

vi.mock(
  '@/app/work-items/_components/work-item-description/work-item-description-view',
  () => ({
    DescriptionView: () => <div data-testid="description-view" />,
  })
);

vi.mock(
  '@/app/work-items/_components/work-item-description/work-item-description-editor',
  () => ({
    default: () => <div data-testid="description-editor" />,
  })
);

vi.mock(
  '@/app/work-items/_components/work-item-attachments/work-item-attachments-section',
  () => ({
    AttachmentsSection: () => <div data-testid="attachments-section" />,
  })
);

vi.mock(
  '@/app/work-items/_components/work-item-details/work-item-activity-tabs',
  () => ({
    WorkItemActivityTabs: ({
      onExcelUploadClick,
    }: {
      onExcelUploadClick?: () => void;
    }) => (
      <div data-testid="activity-tabs">
        {onExcelUploadClick ? (
          <button type="button" onClick={onExcelUploadClick}>
            Open Excel upload
          </button>
        ) : null}
      </div>
    ),
  })
);

vi.mock(
  '@/app/work-items/_components/work-item-work-logs/work-item-work-log-excel-dialog',
  () => ({
    WorkItemWorkLogExcelDialog: ({
      open,
      onImported,
    }: {
      open: boolean;
      // eslint-disable-next-line no-unused-vars -- callback signature
      onImported: (count: number) => void;
    }) =>
      open ? (
        <button type="button" onClick={() => onImported(2)}>
          Complete Excel import
        </button>
      ) : null,
  })
);

vi.mock(
  '@/app/work-items/_components/work-item-details/work-item-details-sidebar',
  () => ({
    default: () => <aside data-testid="work-item-sidebar" />,
  })
);

vi.mock(
  '@/app/work-items/_components/work-item-form/work-item-form-dialog',
  () => ({
    WorkItemFormDialog: ({
      open,
      title,
      parentId,
      allowedTypes,
      onSuccess,
      onClose,
    }: {
      open: boolean;
      title: string;
      parentId?: string | null;
      allowedTypes?: readonly string[];
      // eslint-disable-next-line no-unused-vars
      onSuccess?: (workItem: unknown) => void;
      onClose?: () => void;
    }) =>
      open ? (
        <div data-testid="subtask-dialog">
          <span>{title}</span>
          <span data-testid="dialog-parent-id">{parentId}</span>
          <span data-testid="dialog-allowed-types">
            {allowedTypes?.join(',') ?? ''}
          </span>
          <button
            type="button"
            onClick={() => onSuccess?.(workItemFactory.build())}
          >
            Succeed create
          </button>
          <button type="button" onClick={onClose}>
            Close dialog
          </button>
        </div>
      ) : null,
  })
);

vi.mock(
  '@/app/work-items/_components/work-item-subtasks/work-item-link-subtask-dialog',
  () => ({
    WorkItemLinkSubtaskDialog: ({
      open,
      parentWorkItemId,
      childType,
      onLinked,
      onOpenChange,
    }: {
      open: boolean;
      parentWorkItemId: string;
      childType: string;
      onLinked?: () => void;
      // eslint-disable-next-line no-unused-vars
      onOpenChange?: (open: boolean) => void;
    }) =>
      open ? (
        <div data-testid="link-subtask-dialog">
          <span>Link Subtask</span>
          <span data-testid="link-parent-id">{parentWorkItemId}</span>
          <span data-testid="link-child-type">{childType}</span>
          <button type="button" onClick={() => onLinked?.()}>
            Succeed link
          </button>
          <button type="button" onClick={() => onOpenChange?.(false)}>
            Close link dialog
          </button>
        </div>
      ) : null,
  })
);

vi.mock(
  '@/app/work-items/_components/work-item-subtasks/work-item-unlink-subtask-dialog',
  () => ({
    UnlinkSubtaskButton: ({ onClick }: { onClick: () => void }) => (
      <button type="button" aria-label="Unlink subtask" onClick={onClick}>
        Unlink
      </button>
    ),
    WorkItemUnlinkSubtaskDialog: ({
      open,
      childId,
      onUnlinked,
      onOpenChange,
    }: {
      open: boolean;
      childId: string;
      onUnlinked?: () => void;
      // eslint-disable-next-line no-unused-vars
      onOpenChange?: (open: boolean) => void;
    }) =>
      open ? (
        <div data-testid="unlink-subtask-dialog">
          <span data-testid="unlink-child-id">{childId}</span>
          <button type="button" onClick={() => onUnlinked?.()}>
            Succeed unlink
          </button>
          <button type="button" onClick={() => onOpenChange?.(false)}>
            Close unlink dialog
          </button>
        </div>
      ) : null,
  })
);

describe('WorkItemDetails subtasks', () => {
  const project = projectFactory.build();
  const members = userFactory.buildList(1).map((user) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    profile_picture: null,
  }));

  beforeEach(() => {
    vi.clearAllMocks();
    isUserOnlineMock.mockImplementation(() => false);
    resetNextNavigationMock();
    configureNextNavigationMock({ pathname: '/work-items/wi-story' });
  });

  it('shows Create subtask for Story and opens dialog with Task + parent_id', () => {
    // Arrange
    const story = workItemFactory.build({
      id: 'wi-story',
      type: 'Story',
      title: 'Parent story',
      project_id: project.id,
    });

    render(
      <WorkItemDetails
        workItemDetails={story}
        project={project}
        projectMembers={members}
      />
    );

    // Act
    fireEvent.click(screen.getByRole('button', { name: /Create subtask/i }));

    // Assert
    expect(screen.getByTestId('subtask-dialog')).toBeInTheDocument();
    expect(screen.getByText('Create Subtask')).toBeInTheDocument();
    expect(screen.getByTestId('dialog-parent-id')).toHaveTextContent(
      'wi-story'
    );
    expect(screen.getByTestId('dialog-allowed-types')).toHaveTextContent(
      'Task'
    );
  });

  it('hides Create subtask for Issue (leaf type)', () => {
    // Arrange
    const issue = workItemFactory.build({
      id: 'wi-issue',
      type: 'Issue',
      title: 'Leaf issue',
      project_id: project.id,
    });

    render(
      <WorkItemDetails
        workItemDetails={issue}
        project={project}
        projectMembers={members}
      />
    );

    // Assert
    expect(
      screen.queryByRole('button', { name: /Create subtask/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Link existing subtask/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Subtasks' })
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('path-breadcrumb')).toBeInTheDocument();
  });

  it('renders Subtasks section with children and empty state', () => {
    // Arrange — empty
    const story = workItemFactory.build({
      id: 'wi-story',
      type: 'Story',
      project_id: project.id,
    });
    const { rerender } = render(
      <WorkItemDetails
        workItemDetails={story}
        project={project}
        childWorkItems={[]}
        projectMembers={members}
      />
    );

    // Assert
    expect(
      screen.getByRole('heading', { name: 'Subtasks' })
    ).toBeInTheDocument();
    expect(screen.getByText(/No subtasks yet/i)).toBeInTheDocument();

    // Arrange — with children (mixed completion)
    const doneChild = workItemFactory.build({
      id: 'wi-child-done',
      title: 'Child task title',
      type: 'Task',
      parent_id: story.id,
      status: 'Done',
    });
    const inProgressChild = workItemFactory.build({
      id: 'wi-child-wip',
      title: 'In progress child',
      type: 'Task',
      parent_id: story.id,
      status: 'InProgress',
    });
    const todoChild = workItemFactory.build({
      id: 'wi-child-todo',
      title: 'Todo child',
      type: 'Task',
      parent_id: story.id,
      status: 'ToDo',
    });
    rerender(
      <WorkItemDetails
        workItemDetails={story}
        project={project}
        childWorkItems={[doneChild, inProgressChild, todoChild]}
        projectMembers={members}
      />
    );

    // Assert — (100 + 25 + 0) / 3 ≈ 42
    expect(screen.getByText('Child task title')).toBeInTheDocument();
    expect(screen.getByText('42% Done')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /Child task title/i })
    ).toHaveAttribute('href', '/work-items/wi-child-done');
  });

  it('shows presence only for online subtask assignees', () => {
    const story = workItemFactory.build({
      id: 'wi-story',
      type: 'Story',
      project_id: project.id,
    });
    const onlineChild = workItemFactory.build({
      id: 'wi-child-online',
      title: 'Online assigned child',
      type: 'Task',
      parent_id: story.id,
      assignee_id: 'online-subtask-user-id',
      assignee: {
        id: 'online-subtask-user-id',
        name: 'Online Subtask Assignee',
        email: 'online-subtask@example.com',
        profile_picture: null,
      },
    });
    const offlineChild = workItemFactory.build({
      id: 'wi-child-offline',
      title: 'Offline assigned child',
      type: 'Task',
      parent_id: story.id,
      assignee_id: 'offline-subtask-user-id',
      assignee: {
        id: 'offline-subtask-user-id',
        name: 'Offline Subtask Assignee',
        email: 'offline-subtask@example.com',
        profile_picture: null,
      },
    });
    isUserOnlineMock.mockImplementation(
      (userId) => userId === 'online-subtask-user-id'
    );

    render(
      <WorkItemDetails
        workItemDetails={story}
        project={project}
        childWorkItems={[onlineChild, offlineChild]}
        projectMembers={members}
      />
    );

    expect(isUserOnlineMock).toHaveBeenCalledWith('online-subtask-user-id');
    expect(isUserOnlineMock).toHaveBeenCalledWith('offline-subtask-user-id');
    expect(
      within(screen.getByTitle('Online Subtask Assignee')).getByLabelText(
        'Online'
      )
    ).toBeInTheDocument();
    expect(
      within(screen.getByTitle('Offline Subtask Assignee')).queryByLabelText(
        'Online'
      )
    ).not.toBeInTheDocument();
  });

  it('keeps unassigned subtasks offline without checking a null user ID', () => {
    const story = workItemFactory.build({
      id: 'wi-story',
      type: 'Story',
      project_id: project.id,
    });
    const unassignedChild = workItemFactory.build({
      id: 'wi-child-unassigned',
      title: 'Unassigned child',
      type: 'Task',
      parent_id: story.id,
      assignee_id: null,
      assignee: null,
    });

    render(
      <WorkItemDetails
        workItemDetails={story}
        project={project}
        childWorkItems={[unassignedChild]}
        projectMembers={members}
      />
    );

    expect(isUserOnlineMock).not.toHaveBeenCalledWith(null);
    const unassignedAvatar = screen.getByTitle('Unassigned');
    expect(within(unassignedAvatar).getByText('?')).toBeInTheDocument();
    expect(
      within(unassignedAvatar).queryByLabelText('Online')
    ).not.toBeInTheDocument();
  });

  it('shows active comment counts on each subtask row', () => {
    // Arrange
    const story = workItemFactory.build({
      id: 'wi-story',
      type: 'Story',
      project_id: project.id,
    });
    const withComments = workItemFactory.build({
      id: 'wi-child-comments',
      title: 'Discussed child',
      type: 'Task',
      parent_id: story.id,
    });
    const withoutComments = workItemFactory.build({
      id: 'wi-child-quiet',
      title: 'Quiet child',
      type: 'Task',
      parent_id: story.id,
    });

    render(
      <WorkItemDetails
        workItemDetails={story}
        project={project}
        childWorkItems={[withComments, withoutComments]}
        childCommentCounts={{
          'wi-child-comments': 3,
          'wi-child-quiet': 0,
        }}
        projectMembers={members}
      />
    );

    // Assert — both rows render; counts appear as text next to the icon
    expect(screen.getByText('Discussed child')).toBeInTheDocument();
    expect(screen.getByText('Quiet child')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getAllByText('0')).toHaveLength(1);
  });

  it('refreshes the page after a successful subtask create', async () => {
    // Arrange
    const story = workItemFactory.build({
      id: 'wi-story',
      type: 'Story',
      project_id: project.id,
    });

    render(
      <WorkItemDetails
        workItemDetails={story}
        project={project}
        projectMembers={members}
      />
    );

    // Act
    fireEvent.click(screen.getByRole('button', { name: /Create subtask/i }));
    fireEvent.click(screen.getByRole('button', { name: /Succeed create/i }));

    // Assert
    await waitFor(() => {
      expect(mockRefresh).toHaveBeenCalledTimes(1);
    });
  });

  it('refreshes worklogs and time tracking after an Excel import', async () => {
    const story = workItemFactory.build({
      id: 'wi-story',
      type: 'Story',
      project_id: project.id,
    });
    render(
      <WorkItemDetails
        workItemDetails={story}
        project={project}
        projectMembers={members}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Open Excel upload' }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Complete Excel import' })
    );

    await waitFor(() => {
      expect(mockRefresh).toHaveBeenCalledOnce();
    });
  });

  it('opens Link Subtask from Subtasks + and keeps Create separate', async () => {
    // Arrange
    const story = workItemFactory.build({
      id: 'wi-story',
      type: 'Story',
      project_id: project.id,
    });
    const linkable = workItemFactory.build({
      id: 'wi-orphan-task',
      type: 'Task',
      title: 'Orphan task',
      parent_id: null,
      project_id: project.id,
    });

    render(
      <WorkItemDetails
        workItemDetails={story}
        project={project}
        projectMembers={members}
        linkableWorkItems={[linkable]}
      />
    );

    // Act — link via section plus
    fireEvent.click(
      screen.getByRole('button', { name: /Link existing subtask/i })
    );

    // Assert
    expect(screen.getByTestId('link-subtask-dialog')).toBeInTheDocument();
    expect(screen.getByTestId('link-parent-id')).toHaveTextContent('wi-story');
    expect(screen.getByTestId('link-child-type')).toHaveTextContent('Task');
    expect(screen.queryByTestId('subtask-dialog')).not.toBeInTheDocument();

    // Act — create still works independently
    fireEvent.click(screen.getByRole('button', { name: /Close link dialog/i }));
    fireEvent.click(screen.getByRole('button', { name: /Create subtask/i }));

    // Assert
    expect(screen.getByTestId('subtask-dialog')).toBeInTheDocument();
    expect(screen.queryByTestId('link-subtask-dialog')).not.toBeInTheDocument();
  });

  it('refreshes after linking an existing subtask', async () => {
    // Arrange
    const story = workItemFactory.build({
      id: 'wi-story',
      type: 'Story',
      project_id: project.id,
    });

    render(
      <WorkItemDetails
        workItemDetails={story}
        project={project}
        projectMembers={members}
      />
    );

    // Act
    fireEvent.click(
      screen.getByRole('button', { name: /Link existing subtask/i })
    );
    fireEvent.click(screen.getByRole('button', { name: /Succeed link/i }));

    // Assert
    await waitFor(() => {
      expect(mockRefresh).toHaveBeenCalledTimes(1);
    });
  });

  it('opens unlink confirm from a subtask row and refreshes after unlink', async () => {
    // Arrange
    const story = workItemFactory.build({
      id: 'wi-story',
      type: 'Story',
      project_id: project.id,
    });
    const child = workItemFactory.build({
      id: 'wi-child',
      title: 'Child to unlink',
      type: 'Task',
      parent_id: story.id,
    });

    render(
      <WorkItemDetails
        workItemDetails={story}
        project={project}
        projectMembers={members}
        childWorkItems={[child]}
      />
    );

    // Act
    fireEvent.click(screen.getByRole('button', { name: /Unlink subtask/i }));

    // Assert
    expect(screen.getByTestId('unlink-subtask-dialog')).toBeInTheDocument();
    expect(screen.getByTestId('unlink-child-id')).toHaveTextContent('wi-child');

    // Act
    fireEvent.click(screen.getByRole('button', { name: /Succeed unlink/i }));

    // Assert
    await waitFor(() => {
      expect(mockRefresh).toHaveBeenCalledTimes(1);
    });
  });

  it('makes Done work items read-only except status-related chrome stays usable via sidebar', () => {
    // Arrange
    const doneStory = workItemFactory.build({
      id: 'wi-done',
      type: 'Story',
      title: 'Finished story',
      project_id: project.id,
      status: 'Done',
    });
    const child = workItemFactory.build({
      id: 'wi-child',
      title: 'Child task',
      type: 'Task',
      parent_id: doneStory.id,
      status: 'Done',
    });

    render(
      <WorkItemDetails
        workItemDetails={doneStory}
        project={project}
        projectMembers={members}
        childWorkItems={[child]}
      />
    );

    // Assert — mutations hidden
    expect(
      screen.queryByRole('button', { name: /Edit title/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Edit description/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^Attach$/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Create subtask/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Link existing subtask/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Unlink subtask/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Link issue/i })
    ).not.toBeInTheDocument();
  });
});

describe('WorkItemDetails project integration shortcuts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isUserOnlineMock.mockImplementation(() => false);
    resetNextNavigationMock();
    configureNextNavigationMock({ pathname: '/work-items/wi-figma' });
  });

  it('shows the associated project Figma and GitHub shortcuts for a regular viewer', () => {
    const figmaUrl =
      'https://www.figma.com/design/file-1/Alice?node-id=1-2&t=abc123';
    const project = projectFactory.build({
      figma_url: figmaUrl,
      github_repo: 'alice/example-repository',
    });
    const workItem = workItemFactory.build({
      id: 'wi-figma',
      project_id: project.id,
    });

    render(<WorkItemDetails workItemDetails={workItem} project={project} />);

    expect(
      screen.getByRole('link', { name: 'Open Figma project design' })
    ).toHaveAttribute('href', figmaUrl);
    expect(
      screen.getByRole('link', { name: 'Open GitHub repository' })
    ).toHaveAttribute('href', 'https://github.com/alice/example-repository');
    expect(screen.queryByRole('link', { name: /Jira/i })).toBeNull();
    expect(screen.getByText(project.name)).toBeInTheDocument();
    expect(screen.getByText(workItem.assignee!.name)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Attach' })).toBeInTheDocument();
    expect(integrationSummaryRequestMock).not.toHaveBeenCalled();
  });

  it.each([
    {
      label: 'Figma only',
      project: projectFactory.build({
        figma_url: 'https://www.figma.com/design/file-1/Alice',
        github_repo: null,
      }),
      visibleName: 'Open Figma project design',
      absentName: 'Open GitHub repository',
    },
    {
      label: 'GitHub only',
      project: projectFactory.build({
        figma_url: null,
        github_repo: 'alice/example-repository',
      }),
      visibleName: 'Open GitHub repository',
      absentName: 'Open Figma project design',
    },
  ])('renders $label configuration', ({ project, visibleName, absentName }) => {
    const workItem = workItemFactory.build({
      id: 'wi-integrations',
      project_id: project.id,
    });

    render(<WorkItemDetails workItemDetails={workItem} project={project} />);

    expect(screen.getByRole('link', { name: visibleName })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: absentName })).toBeNull();
    expect(screen.queryByRole('link', { name: /Jira/i })).toBeNull();
  });

  it.each([
    {
      label: 'missing destinations',
      project: projectFactory.build({ figma_url: null, github_repo: null }),
    },
    {
      label: 'invalid destinations',
      project: projectFactory.build({
        figma_url: 'https://example.com/not-figma',
        github_repo: 'https://example.com/not-github',
      }),
    },
    {
      label: 'missing project',
      project: null,
    },
  ])('omits shortcuts for $label without breaking details', ({ project }) => {
    const workItem = workItemFactory.build({
      id: 'wi-integrations',
      project_id: project?.id ?? 'missing-project',
    });

    render(<WorkItemDetails workItemDetails={workItem} project={project} />);

    expect(
      screen.queryByRole('link', { name: 'Open Figma project design' })
    ).toBeNull();
    expect(
      screen.queryByRole('link', { name: 'Open GitHub repository' })
    ).toBeNull();
    expect(
      screen.getByRole('heading', { name: workItem.title })
    ).toBeInTheDocument();
  });

  it.each([
    {
      label: 'Figma',
      project: projectFactory.build({
        figma_url: 'https://example.com/not-figma',
        github_repo: 'alice/example-repository',
      }),
      visibleName: 'Open GitHub repository',
      absentName: 'Open Figma project design',
    },
    {
      label: 'GitHub',
      project: projectFactory.build({
        figma_url: 'https://www.figma.com/design/file-1/Alice',
        github_repo: 'https://example.com/not-github',
      }),
      visibleName: 'Open Figma project design',
      absentName: 'Open GitHub repository',
    },
  ])(
    'suppresses only an invalid $label destination',
    ({ project, visibleName, absentName }) => {
      const workItem = workItemFactory.build({
        id: 'wi-integrations',
        project_id: project.id,
      });

      render(<WorkItemDetails workItemDetails={workItem} project={project} />);

      expect(
        screen.getByRole('link', { name: visibleName })
      ).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: absentName })).toBeNull();
    }
  );

  it('does not expose shortcuts from a project unrelated to the work item', () => {
    const unrelatedProject = projectFactory.build({
      id: 'project-b',
      figma_url: 'https://www.figma.com/design/file-b/Unrelated',
      github_repo: 'unrelated/repository',
    });
    const workItem = workItemFactory.build({
      id: 'wi-project-a',
      project_id: 'project-a',
    });

    render(
      <WorkItemDetails workItemDetails={workItem} project={unrelatedProject} />
    );

    expect(
      screen.queryByRole('link', { name: 'Open Figma project design' })
    ).toBeNull();
    expect(
      screen.queryByRole('link', { name: 'Open GitHub repository' })
    ).toBeNull();
    expect(screen.queryByRole('link', { name: /Jira/i })).toBeNull();
  });

  it('reflects updated and removed destinations from refreshed project props', () => {
    const workItem = workItemFactory.build({
      id: 'wi-figma',
      project_id: 'project-a',
    });
    const firstUrl = 'https://www.figma.com/design/file-a/First';
    const secondUrl = 'https://www.figma.com/board/file-a/Second?node-id=3-4';
    const project = projectFactory.build({
      id: 'project-a',
      figma_url: firstUrl,
      github_repo: 'alice/first-repository',
    });

    const view = render(
      <WorkItemDetails workItemDetails={workItem} project={project} />
    );
    expect(
      screen.getByRole('link', { name: 'Open Figma project design' })
    ).toHaveAttribute('href', firstUrl);
    expect(
      screen.getByRole('link', { name: 'Open GitHub repository' })
    ).toHaveAttribute('href', 'https://github.com/alice/first-repository');

    view.rerender(
      <WorkItemDetails
        workItemDetails={workItem}
        project={{
          ...project,
          figma_url: secondUrl,
          github_repo: 'alice/second-repository',
        }}
      />
    );
    expect(
      screen.getByRole('link', { name: 'Open Figma project design' })
    ).toHaveAttribute('href', secondUrl);
    expect(
      screen.getByRole('link', { name: 'Open GitHub repository' })
    ).toHaveAttribute('href', 'https://github.com/alice/second-repository');

    view.rerender(
      <WorkItemDetails
        workItemDetails={workItem}
        project={{ ...project, figma_url: null, github_repo: null }}
      />
    );
    expect(
      screen.queryByRole('link', { name: 'Open Figma project design' })
    ).toBeNull();
    expect(
      screen.queryByRole('link', { name: 'Open GitHub repository' })
    ).toBeNull();
  });

  it('switches project destinations without retaining previous links', () => {
    const projectA = projectFactory.build({
      id: 'project-a',
      figma_url: 'https://www.figma.com/design/file-a/Project-A',
      github_repo: 'alice/project-a',
    });
    const projectB = projectFactory.build({
      id: 'project-b',
      figma_url: 'https://www.figma.com/design/file-b/Project-B',
      github_repo: 'alice/project-b',
    });
    const workItemA = workItemFactory.build({
      id: 'wi-a',
      project_id: projectA.id,
    });
    const workItemB = workItemFactory.build({
      id: 'wi-b',
      project_id: projectB.id,
    });

    const view = render(
      <WorkItemDetails
        key={workItemA.id}
        workItemDetails={workItemA}
        project={projectA}
      />
    );
    expect(
      screen.getByRole('link', { name: 'Open Figma project design' })
    ).toHaveAttribute('href', projectA.figma_url);
    expect(
      screen.getByRole('link', { name: 'Open GitHub repository' })
    ).toHaveAttribute('href', 'https://github.com/alice/project-a');

    view.rerender(
      <WorkItemDetails
        key={workItemB.id}
        workItemDetails={workItemB}
        project={projectB}
      />
    );
    const link = screen.getByRole('link', {
      name: 'Open Figma project design',
    });
    expect(link).toHaveAttribute('href', projectB.figma_url);
    expect(link).not.toHaveAttribute('href', projectA.figma_url);
    const githubLink = screen.getByRole('link', {
      name: 'Open GitHub repository',
    });
    expect(githubLink).toHaveAttribute(
      'href',
      'https://github.com/alice/project-b'
    );
    expect(githubLink).not.toHaveAttribute(
      'href',
      'https://github.com/alice/project-a'
    );
  });
});
