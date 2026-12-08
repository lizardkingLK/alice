import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ProjectMembersTab } from '@/app/projects/_components/project-details/project-members-tab';
import {
  removeProjectMember,
  type Project,
  type ProjectMemberWithUser,
} from '@/app/projects/_services/projects.mutations.client';
import type { User } from '@/app/users/_services/users.mutations.client';
import { UserRole } from '@repo/types';

/* eslint-disable no-unused-vars -- callback signature */
type IsUserOnline = (userId: string) => boolean;
/* eslint-enable no-unused-vars */

const { isUserOnlineMock } = vi.hoisted(() => ({
  isUserOnlineMock: vi.fn<IsUserOnline>().mockReturnValue(false),
}));

vi.mock('@/components/realtime/realtime-provider', () => ({
  useRealtime: () => ({ isUserOnline: isUserOnlineMock }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    refresh: vi.fn(),
  }),
}));

vi.mock('@/app/projects/_services/projects.mutations.client', () => ({
  addProjectMember: vi.fn(),
  removeProjectMember: vi.fn(),
}));

const baseProject = {
  id: 'project-1',
  name: 'Alice',
  key: 'ALICE',
  description: null,
  status: 'active',
  start_date: null,
  end_date: null,
  owner_id: 'user-manager',
  created_by: 'user-admin',
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
  deleted_at: null,
  updated_by: null,
  jira_project_key: null,
  jira_connection_id: null,
  github_repo: null,
  logo_url: null,
  cover_picture: null,
  attributes_config: null,
  workflow_config: null,
} as unknown as Project;

function member(
  userId: string,
  name: string,
  role: UserRole
): ProjectMemberWithUser {
  return {
    project_id: 'project-1',
    user_id: userId,
    status: 'active',
    created_at: '2026-01-01T00:00:00.000Z',
    user: {
      id: userId,
      name,
      email: `${userId}@example.com`,
      role,
    },
  };
}

describe('ProjectMembersTab protected members', () => {
  const allUsers: User[] = [];

  beforeEach(() => {
    vi.clearAllMocks();
    isUserOnlineMock.mockReturnValue(false);
  });

  it('disables remove for owner and creator', () => {
    render(
      <ProjectMembersTab
        project={baseProject}
        members={[
          member('user-manager', 'Manager Owner', 'manager'),
          member('user-admin', 'Admin Creator', 'admin'),
          member('user-member', 'Member', 'member'),
        ]}
        allUsers={allUsers}
        currentUserId="user-manager"
        currentUserRole="manager"
      />
    );

    expect(
      screen.getByTitle(
        'Cannot remove the project owner. Change the owner on the project first.'
      )
    ).toBeDisabled();
    expect(
      screen.getByTitle(
        'Cannot remove the project creator. The admin who created this project stays assigned.'
      )
    ).toBeDisabled();
    expect(screen.getByTitle('Remove Member')).not.toBeDisabled();
  });

  it('asks for confirmation before removing a member', () => {
    vi.mocked(removeProjectMember).mockResolvedValue(undefined);

    render(
      <ProjectMembersTab
        project={baseProject}
        members={[
          member('user-manager', 'Manager Owner', 'manager'),
          member('user-member', 'Member', 'member'),
        ]}
        allUsers={allUsers}
        currentUserId="user-manager"
        currentUserRole="manager"
      />
    );

    fireEvent.click(screen.getByTitle('Remove Member'));
    expect(removeProjectMember).not.toHaveBeenCalled();

    const confirmDialog = screen.getByRole('alertdialog');
    expect(
      within(confirmDialog).getByRole('heading', { name: /remove member/i })
    ).toBeInTheDocument();
    expect(
      within(confirmDialog).getByText(/lose access to this project workspace/i)
    ).toBeInTheDocument();

    fireEvent.click(
      within(confirmDialog).getByRole('button', { name: /^remove member$/i })
    );
    expect(removeProjectMember).toHaveBeenCalledWith(
      'project-1',
      'user-member'
    );
  });

  it('shows presence only for online project members', () => {
    isUserOnlineMock.mockImplementation(
      (userId) => userId === 'online-user-id'
    );

    render(
      <ProjectMembersTab
        project={baseProject}
        members={[
          member('online-user-id', 'Online Member', 'member'),
          member('offline-user-id', 'Offline Member', 'member'),
        ]}
        allUsers={allUsers}
        currentUserRole="member"
      />
    );

    expect(isUserOnlineMock).toHaveBeenCalledWith('online-user-id');
    expect(isUserOnlineMock).toHaveBeenCalledWith('offline-user-id');
    expect(
      within(screen.getByTitle('Online Member')).getByLabelText('Online')
    ).toBeInTheDocument();
    expect(
      within(screen.getByTitle('Offline Member')).queryByLabelText('Online')
    ).not.toBeInTheDocument();
  });

  it('hides the user limit notice when the toggle is off', () => {
    render(
      <ProjectMembersTab
        project={baseProject}
        members={[member('user-member', 'Member', 'member')]}
        allUsers={allUsers}
        userLimit={{ enabled: false, limit: 10, used: 10 }}
        currentUserRole="manager"
      />
    );

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows the user limit notice when the workspace is near the cap', () => {
    render(
      <ProjectMembersTab
        project={baseProject}
        members={[member('user-member', 'Member', 'member')]}
        allUsers={allUsers}
        userLimit={{ enabled: true, limit: 10, used: 8 }}
        currentUserRole="manager"
      />
    );

    expect(screen.getByRole('status')).toHaveTextContent('8 of 10 users used.');
  });
});
