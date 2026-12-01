import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ProjectForm } from '@/app/projects/_components/project-form';
import {
  createProject,
  updateProject,
} from '@/app/projects/_services/projects.mutations.client';
import { invalidateProjectDropdownCache } from '@/app/projects/_services/projects.cache.actions.server';
import type { User } from '@/app/users/_services/users.mutations.client';
import { apiFetch } from '@/lib/api/api-fetch.mutations.use.client';
import {
  clearProjectCreationDraft,
  readProjectCreationDraft,
  saveProjectCreationDraft,
  type ProjectCreationDraft,
} from '@/app/projects/_helpers/project-creation-draft-storage';
import { writeProjectCreationDraftAuto } from '@/app/projects/_helpers/project-creation-draft-preference';
import {
  getComboboxOptions,
  pickComboboxOption,
} from '../helpers/pick-combobox-option';
import { buildDefaultProjectTypeDefs } from '@repo/types';

vi.mock('@/lib/api/api-fetch.mutations.use.client', () => ({
  apiFetch: vi.fn(),
}));

vi.mock('@/app/projects/_services/projects.mutations.client', () => ({
  createProject: vi.fn(),
  updateProject: vi.fn(),
}));

vi.mock('@/app/projects/_services/projects.cache.actions.server', () => ({
  invalidateProjectDropdownCache: vi.fn(),
}));

vi.mock('@/app/projects/_helpers/project-creation-draft-storage', () => ({
  PROJECT_CREATION_DRAFT_VERSION: 5,
  saveProjectCreationDraft: vi.fn(),
  readProjectCreationDraft: vi.fn(),
  clearProjectCreationDraft: vi.fn(),
}));

vi.mock('@/app/chat/_services/chat-models.reads.client', () => ({
  listChatModelsForChatClient: vi.fn().mockResolvedValue([]),
}));

vi.mock('@repo/ui/components/ui/select', () =>
  import('../mocks/select').then((module) => module.createSelectMock())
);

const mockUsers: User[] = [
  {
    id: 'user-admin',
    name: 'Admin User',
    email: 'admin@alice.dev',
    role: 'admin',
    active: true,
    membership_status: 'active',
    created_at: '2026-07-09T10:00:00Z',
    updated_at: '2026-07-09T10:00:00Z',
    created_by: null,
    profile_picture: null,
    cover_picture: null,
    status: 'active' as const,
    updated_by: null,
  },
  {
    id: 'user-mgr-1',
    name: 'Manager One',
    email: 'mgr1@alice.dev',
    role: 'manager',
    active: true,
    membership_status: 'active',
    created_at: '2026-07-09T10:00:00Z',
    updated_at: '2026-07-09T10:00:00Z',
    created_by: null,
    profile_picture: null,
    cover_picture: null,
    status: 'active' as const,
    updated_by: null,
  },
  {
    id: 'user-mgr-2',
    name: 'Manager Two',
    email: 'mgr2@alice.dev',
    role: 'manager',
    active: true,
    membership_status: 'active',
    created_at: '2026-07-09T10:00:00Z',
    updated_at: '2026-07-09T10:00:00Z',
    created_by: null,
    profile_picture: null,
    cover_picture: null,
    status: 'active' as const,
    updated_by: null,
  },
  {
    id: 'user-member',
    name: 'Member User',
    email: 'member@alice.dev',
    role: 'member',
    active: true,
    membership_status: 'active',
    created_at: '2026-07-09T10:00:00Z',
    updated_at: '2026-07-09T10:00:00Z',
    created_by: null,
    profile_picture: null,
    cover_picture: null,
    status: 'active' as const,
    updated_by: null,
  },
];

const mockProject = {
  id: 'proj-123',
  name: 'Project Alice',
  key: 'ALICE',
  description: 'Project description details',
  owner_id: 'user-mgr-1',
  status: 'active' as const,
  start_date: '2026-07-10',
  end_date: '2026-08-10',
  created_at: '2026-07-09T10:00:00Z',
  updated_at: '2026-07-09T10:00:00Z',
  created_by: null,
  deleted_at: null,
  updated_by: null,
  attributes_config: null,
  workflow_config: null,
  jira_connection_id: null,
  jira_project_key: null,
  github_repo: null,
  has_github_token: false,
  logo_url: null,
  cover_picture: null,
  owner: {
    id: 'user-mgr-1',
    name: 'Manager One',
    email: 'mgr1@alice.dev',
  },
};

const mockJiraConnection = {
  id: 'conn-1',
  user_id: 'user-mgr-1',
  cloud_id: 'cloud-1',
  site_url: 'https://test.atlassian.net',
  account_email: 'me@test.com',
  scopes: 'read:jira-work',
  status: 'active' as const,
  created_at: '2026-07-09T10:00:00Z',
  updated_at: '2026-07-09T10:00:00Z',
};

const mockGithubConnection = {
  id: 'conn-gh-1',
  name: 'GitHub (octocat)',
  status: 'active' as const,
  account_login: 'octocat',
  account_avatar_url: 'https://github.com/images/error/octocat_happy.gif',
  created_at: '2026-07-09T10:00:00Z',
  updated_at: '2026-07-09T10:00:00Z',
};

const mockProjectCreationDraft: ProjectCreationDraft = {
  version: 5,
  currentStep: 5,
  basicInfo: {
    name: 'Restored Project',
    key: 'RESTORE',
    description: 'Restored project description',
    selectedOwnerId: 'user-mgr-1',
    status: 'archived',
    startDate: '2099-09-01',
    endDate: '2099-10-01',
    workItemTypeDefs: [
      {
        key: 'Epic',
        name: 'Epic',
        description: 'Top-level initiative',
        icon: 'layers',
        color: '#6B5B95',
        level: 0,
      },
      {
        key: 'Story',
        name: 'Story',
        description: 'User story / deliverable',
        icon: 'bookmark',
        color: '#3B6FDB',
        level: 1,
      },
    ],
  },
  imports: {
    importFromJira: true,
    jiraConnectionId: 'conn-1',
    jiraProjectKey: 'TEST',
  },
  sourceControl: {
    enableGithub: true,
    githubOwner: 'octocat',
    githubRepoName: 'hello-world',
  },
  integrations: {
    aiBindingIds: [],
    defaultAiIntegrationId: null,
  },
  sprint: {
    createInitialSprint: true,
    sprintName: 'Restored Sprint',
    sprintGoal: 'Restore the saved work',
    sprintStartDate: '2099-09-01',
    sprintEndDate: '2099-09-14',
  },
  team: {
    createInitialTeam: true,
    teamName: 'Restored Team',
    teamDescription: 'Restored team description',
    teamManagerId: 'user-mgr-2',
    teamTechStack: 'TypeScript',
    teamMemberIds: ['user-member'],
    projectMemberIds: ['user-mgr-1'],
  },
};

function mockJiraApiFetch(options?: {
  connections?: (typeof mockJiraConnection)[];
  importedCount?: number;
  githubConnections?: (typeof mockGithubConnection)[];
  githubRepos?: unknown[];
}) {
  const connections = options?.connections ?? [mockJiraConnection];
  const importedCount = options?.importedCount ?? 2;
  const githubConnections = options?.githubConnections ?? [];
  const githubRepos = options?.githubRepos ?? [];

  vi.mocked(apiFetch).mockImplementation(async (path: string) => {
    if (path === '/api/jira/connections') {
      return { connections };
    }
    if (path === '/api/jira/connections/conn-1/projects') {
      return {
        projects: [{ id: '10000', key: 'TEST', name: 'Test Project' }],
      };
    }
    if (path === '/api/projects/proj-123/jira/import') {
      return { importedCount };
    }
    if (path === '/api/jira/oauth/start') {
      return { url: 'https://auth.atlassian.com/authorize' };
    }
    if (path === '/api/github/connections') {
      return { connections: githubConnections };
    }
    if (path.startsWith('/api/github/repositories')) {
      return { repositories: githubRepos };
    }
    if (path === '/api/github/app/install/start') {
      return {
        url: 'https://github.com/apps/alice-dev/installations/new',
      };
    }
    if (path === '/api/github/oauth/start') {
      return { url: 'https://github.com/login/oauth/authorize' };
    }
    throw new Error(`Unexpected apiFetch path: ${path}`);
  });
}

async function fillStep1Basics() {
  fireEvent.change(screen.getByLabelText(/Project Name/i), {
    target: { value: 'Project Alice' },
  });
  fireEvent.change(screen.getByLabelText(/Project Key/i), {
    target: { value: 'alice' },
  });
}

function selectProjectOwnerOnMembersStep(ownerName = 'Manager One') {
  fireEvent.click(
    screen.getByRole('radio', {
      name: new RegExp(`Mark ${ownerName} as owner`, 'i'),
    })
  );
}

import { clearGithubCache } from '@/app/projects/_services/github-connection-cache';

async function advanceCreateFormToStep(targetStep: 1 | 2 | 3 | 4 | 5) {
  for (let nextStep = 2; nextStep <= targetStep; nextStep += 1) {
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    if (nextStep === 2) {
      await screen.findByText('Work-Item Types');
    } else if (nextStep === 3) {
      await screen.findByText('Project management');
      await screen.findByText('Source control');
      await screen.findByText('AI agents');
    } else if (nextStep === 4) {
      await screen.findByRole('checkbox', {
        name: /Create an initial sprint/i,
      });
    } else {
      await screen.findByRole('checkbox', {
        name: /Create an initial team/i,
      });
    }
  }
}

async function advanceCreateFormToIntegrationsStep() {
  await advanceCreateFormToStep(3);
}

async function advanceCreateFormToSprintStep() {
  await advanceCreateFormToStep(4);
}

async function advanceCreateFormToTeamStep() {
  await advanceCreateFormToStep(5);
}

describe('ProjectForm Component', () => {
  beforeEach(() => {
    localStorage.clear();
    clearGithubCache();
    mockJiraApiFetch({ connections: [] });
    vi.mocked(invalidateProjectDropdownCache).mockResolvedValue(undefined);
    vi.mocked(saveProjectCreationDraft).mockReturnValue(true);
    vi.mocked(readProjectCreationDraft).mockReturnValue(null);
    vi.mocked(clearProjectCreationDraft).mockReturnValue(true);
  });

  afterEach(() => {
    vi.clearAllMocks();
    clearGithubCache();
  });

  it('shows project members with owner radios on the Members step', async () => {
    render(<ProjectForm users={mockUsers} />);

    expect(screen.queryByLabelText(/Project Owner/i)).not.toBeInTheDocument();

    await fillStep1Basics();
    await advanceCreateFormToTeamStep();

    expect(screen.getByText(/Project members/i)).toBeInTheDocument();
    expect(
      screen.getByRole('radio', { name: /Mark Manager One as owner/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Quick create user/i })
    ).toBeInTheDocument();
  });

  it('performs required field validation on submit', async () => {
    render(<ProjectForm users={mockUsers} />);

    const nextBtn = screen.getByRole('button', { name: /Next/i });
    fireEvent.click(nextBtn);

    expect(
      await screen.findByText(/Project Name is required/i)
    ).toBeInTheDocument();
  });

  it('submits correctly in create mode and calls onSuccess', async () => {
    const onSuccess = vi.fn();
    const onProjectUpdated = vi.fn();
    vi.mocked(createProject).mockResolvedValue({
      accepted: true,
      message: "Project creation started. You'll be notified when it's ready.",
      correlationId: 'corr-1',
    });

    render(
      <ProjectForm
        users={mockUsers}
        currentUserId="user-admin"
        onSuccess={onSuccess}
        onProjectUpdated={onProjectUpdated}
      />
    );

    fireEvent.change(screen.getByLabelText(/Project Name/i), {
      target: { value: 'Project Alice' },
    });
    fireEvent.change(screen.getByLabelText(/Project Key/i), {
      target: { value: 'alice' },
    });
    fireEvent.change(screen.getByLabelText(/^Description$/i), {
      target: { value: 'Project description details' },
    });
    const startDate = new Date();
    startDate.setFullYear(startDate.getFullYear() + 1);
    const startDateStr = startDate.toISOString().split('T')[0];

    const endDate = new Date(startDate);
    endDate.setMonth(endDate.getMonth() + 1);
    const endDateStr = endDate.toISOString().split('T')[0];

    fireEvent.change(screen.getByLabelText(/Start Date/i), {
      target: { value: startDateStr },
    });
    fireEvent.change(screen.getByLabelText(/End Date/i), {
      target: { value: endDateStr },
    });

    await advanceCreateFormToTeamStep();
    selectProjectOwnerOnMembersStep();
    fireEvent.click(screen.getByRole('button', { name: /Create Project/i }));

    await waitFor(() => {
      expect(createProject).toHaveBeenCalledWith({
        name: 'Project Alice',
        key: 'ALICE',
        description: 'Project description details',
        owner_id: 'user-mgr-1',
        start_date: startDateStr,
        end_date: endDateStr,
        status: 'active',
        attributes_config: null,
        workflow_config: {
          work_item_types: buildDefaultProjectTypeDefs(),
        },
        jira_connection_id: null,
        jira_project_key: null,
        github_repo: null,
        github_connection_id: null,
        github_token: null,
      });
    });

    expect(
      await screen.findByText(/Project creation started/i)
    ).toBeInTheDocument();
    expect(onProjectUpdated).not.toHaveBeenCalled();
    expect(invalidateProjectDropdownCache).toHaveBeenCalledOnce();
    expect(clearProjectCreationDraft).toHaveBeenCalledOnce();
    expect(clearProjectCreationDraft).toHaveBeenCalledWith('user-admin');

    await waitFor(() => expect(onSuccess).toHaveBeenCalled(), {
      timeout: 2_000,
    });
  });

  it('keeps creation successful when draft cleanup fails', async () => {
    const onSuccess = vi.fn();
    vi.mocked(createProject).mockResolvedValue({
      accepted: true,
      message: "Project creation started. You'll be notified when it's ready.",
      correlationId: 'corr-cleanup-failure',
    });
    vi.mocked(clearProjectCreationDraft).mockReturnValue(false);
    render(
      <ProjectForm
        users={mockUsers}
        currentUserId="user-admin"
        onSuccess={onSuccess}
      />
    );

    await fillStep1Basics();
    await advanceCreateFormToTeamStep();
    selectProjectOwnerOnMembersStep();
    fireEvent.click(screen.getByRole('button', { name: /Create Project/i }));

    expect(
      await screen.findByText(/Project creation started/i)
    ).toBeInTheDocument();
    expect(createProject).toHaveBeenCalledOnce();
    expect(clearProjectCreationDraft).toHaveBeenCalledWith('user-admin');
    expect(screen.queryByText(/Failed to create project/i)).toBeNull();
    await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce(), {
      timeout: 2_000,
    });
  });

  it('keeps sprint state local and includes it in the project create payload', async () => {
    vi.mocked(createProject).mockResolvedValue({
      accepted: true,
      message: "Project creation started. You'll be notified when it's ready.",
      correlationId: 'corr-1',
    });
    render(<ProjectForm users={mockUsers} />);

    await fillStep1Basics();
    await advanceCreateFormToSprintStep();

    expect(createProject).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole('checkbox', { name: /Create an initial sprint/i })
    );
    fireEvent.change(screen.getByLabelText(/Sprint Name/i), {
      target: { value: 'Sprint 1' },
    });
    fireEvent.change(screen.getByLabelText(/Sprint Goal/i), {
      target: { value: 'Initial delivery' },
    });
    fireEvent.change(screen.getByLabelText(/Sprint Start Date/i), {
      target: { value: '2099-09-01' },
    });
    fireEvent.change(screen.getByLabelText(/Sprint End Date/i), {
      target: { value: '2099-09-14' },
    });

    expect(createProject).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    await screen.findByRole('checkbox', { name: /Create an initial team/i });
    selectProjectOwnerOnMembersStep();
    fireEvent.click(screen.getByRole('button', { name: /Create Project/i }));

    await waitFor(() => {
      expect(createProject).toHaveBeenCalledWith(
        expect.objectContaining({
          sprint: {
            name: 'Sprint 1',
            goal: 'Initial delivery',
            startDate: '2099-09-01',
            endDate: '2099-09-14',
          },
        })
      );
    });
    expect(invalidateProjectDropdownCache).toHaveBeenCalledOnce();
    expect(apiFetch).not.toHaveBeenCalledWith(
      '/api/sprints',
      expect.anything()
    );
  });

  it('blocks project creation when enabled sprint data is invalid', async () => {
    render(<ProjectForm users={mockUsers} />);

    await fillStep1Basics();
    await advanceCreateFormToSprintStep();
    fireEvent.click(
      screen.getByRole('checkbox', { name: /Create an initial sprint/i })
    );
    fireEvent.change(screen.getByLabelText(/Sprint Name/i), {
      target: { value: 'Sprint 1' },
    });
    fireEvent.change(screen.getByLabelText(/Sprint Start Date/i), {
      target: { value: '2099-09-14' },
    });
    fireEvent.change(screen.getByLabelText(/Sprint End Date/i), {
      target: { value: '2099-09-01' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));

    expect(
      await screen.findByText('End date must be on or after the start date')
    ).toBeInTheDocument();
    expect(createProject).not.toHaveBeenCalled();
  });

  it('includes a trimmed optional team in the project create payload', async () => {
    vi.mocked(createProject).mockResolvedValue({
      accepted: true,
      message: "Project creation started. You'll be notified when it's ready.",
      correlationId: 'corr-1',
    });
    render(<ProjectForm users={mockUsers} />);

    await fillStep1Basics();
    await advanceCreateFormToTeamStep();
    fireEvent.click(
      screen.getByRole('checkbox', { name: /Create an initial team/i })
    );
    fireEvent.change(screen.getByLabelText(/Team Name/i), {
      target: { value: '  Platform Team  ' },
    });
    fireEvent.change(screen.getByLabelText(/^Description$/i), {
      target: { value: '  Builds the platform  ' },
    });
    fireEvent.change(screen.getByLabelText(/Technology Stack/i), {
      target: { value: '  TypeScript  ' },
    });
    await pickComboboxOption(/Team Manager/i, 'Manager One (mgr1@alice.dev)');
    fireEvent.click(
      screen.getByRole('checkbox', {
        name: /Member User \(member@alice\.dev\)/i,
      })
    );
    selectProjectOwnerOnMembersStep();
    fireEvent.click(screen.getByRole('button', { name: /Create Project/i }));

    await waitFor(() => {
      expect(createProject).toHaveBeenCalledWith(
        expect.objectContaining({
          team: {
            name: 'Platform Team',
            description: 'Builds the platform',
            manager_id: 'user-mgr-1',
            tech_stack: 'TypeScript',
            status: 'active',
            member_ids: ['user-member'],
          },
        })
      );
    });
  });

  it('includes both optional team and sprint data in one create payload', async () => {
    vi.mocked(createProject).mockResolvedValue({
      accepted: true,
      message: "Project creation started. You'll be notified when it's ready.",
      correlationId: 'corr-1',
    });
    render(<ProjectForm users={mockUsers} />);

    await fillStep1Basics();
    await advanceCreateFormToSprintStep();
    fireEvent.click(
      screen.getByRole('checkbox', { name: /Create an initial sprint/i })
    );
    fireEvent.change(screen.getByLabelText(/Sprint Name/i), {
      target: { value: 'Sprint 1' },
    });
    fireEvent.change(screen.getByLabelText(/Sprint Start Date/i), {
      target: { value: '2099-09-01' },
    });
    fireEvent.change(screen.getByLabelText(/Sprint End Date/i), {
      target: { value: '2099-09-14' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    await screen.findByRole('checkbox', { name: /Create an initial team/i });
    fireEvent.click(
      screen.getByRole('checkbox', { name: /Create an initial team/i })
    );
    fireEvent.change(screen.getByLabelText(/Team Name/i), {
      target: { value: 'Platform Team' },
    });
    await pickComboboxOption(/Team Manager/i, 'Manager One (mgr1@alice.dev)');
    selectProjectOwnerOnMembersStep();
    fireEvent.click(screen.getByRole('button', { name: /Create Project/i }));

    await waitFor(() => {
      expect(createProject).toHaveBeenCalledWith(
        expect.objectContaining({
          sprint: expect.objectContaining({ name: 'Sprint 1' }),
          team: expect.objectContaining({
            name: 'Platform Team',
            manager_id: 'user-mgr-1',
          }),
        })
      );
    });
  });

  it.each(['', 'A'])(
    'blocks team creation for invalid team name %j',
    async (invalidName) => {
      render(<ProjectForm users={mockUsers} />);

      await fillStep1Basics();
      await advanceCreateFormToTeamStep();
      selectProjectOwnerOnMembersStep();
      fireEvent.click(
        screen.getByRole('checkbox', { name: /Create an initial team/i })
      );
      fireEvent.change(screen.getByLabelText(/Team Name/i), {
        target: { value: invalidName },
      });
      await pickComboboxOption(/Team Manager/i, 'Manager One (mgr1@alice.dev)');
      fireEvent.click(screen.getByRole('button', { name: /Create Project/i }));

      expect(
        await screen.findByText('Team name must be at least 2 characters.')
      ).toBeInTheDocument();
      expect(createProject).not.toHaveBeenCalled();
    }
  );

  it('blocks team creation when no manager is selected', async () => {
    render(<ProjectForm users={mockUsers} />);

    await fillStep1Basics();
    await advanceCreateFormToTeamStep();
    selectProjectOwnerOnMembersStep();
    fireEvent.click(
      screen.getByRole('checkbox', { name: /Create an initial team/i })
    );
    fireEvent.change(screen.getByLabelText(/Team Name/i), {
      target: { value: 'Platform Team' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Create Project/i }));

    expect(
      await screen.findByText('Please select a team manager.')
    ).toBeInTheDocument();
    expect(createProject).not.toHaveBeenCalled();
  });

  it('does not offer inactive users in the initial team step', async () => {
    const inactiveManager: User = {
      ...mockUsers[1]!,
      id: 'inactive-manager',
      name: 'Inactive Manager',
      email: 'inactive@alice.dev',
      active: false,
    };
    render(<ProjectForm users={[...mockUsers, inactiveManager]} />);

    await fillStep1Basics();
    await advanceCreateFormToTeamStep();
    fireEvent.click(
      screen.getByRole('checkbox', { name: /Create an initial team/i })
    );

    const options = await getComboboxOptions(/Team Manager/i);
    expect(options).toHaveLength(3);
    expect(screen.queryByText(/Inactive Manager/)).not.toBeInTheDocument();
  });

  it('does not invalidate the project cache when creation fails', async () => {
    const onSuccess = vi.fn();
    const onProjectUpdated = vi.fn();
    vi.mocked(createProject).mockRejectedValue(
      new Error('Project creation failed.')
    );

    render(
      <ProjectForm
        users={mockUsers}
        currentUserId="user-admin"
        onSuccess={onSuccess}
        onProjectUpdated={onProjectUpdated}
      />
    );

    await fillStep1Basics();
    await advanceCreateFormToTeamStep();
    selectProjectOwnerOnMembersStep();
    fireEvent.click(screen.getByRole('button', { name: /Create Project/i }));

    expect(
      await screen.findByText('Project creation failed.')
    ).toBeInTheDocument();
    expect(invalidateProjectDropdownCache).not.toHaveBeenCalled();
    expect(onProjectUpdated).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
    expect(clearProjectCreationDraft).not.toHaveBeenCalled();

    for (let remainingSteps = 4; remainingSteps > 0; remainingSteps -= 1) {
      fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    }
    expect(screen.getByLabelText(/Project Name/i)).toHaveValue('Project Alice');
  });

  it('populates fields from projectToEdit and updates correctly in edit mode', async () => {
    const onProjectUpdated = vi.fn();
    vi.mocked(updateProject).mockResolvedValue({
      ...mockProject,
      name: 'Project Alice Updated',
    });

    render(
      <ProjectForm
        projectToEdit={mockProject}
        users={mockUsers}
        currentUserId="user-admin"
        onProjectUpdated={onProjectUpdated}
      />
    );

    expect(screen.getByLabelText(/Project Name/i)).toHaveValue('Project Alice');
    expect(screen.getByLabelText(/Project Key/i)).toHaveValue('ALICE');
    expect(screen.getByLabelText(/^Description$/i)).toHaveValue(
      'Project description details'
    );
    expect(screen.getByLabelText(/Project Owner/i)).toHaveValue(
      'Manager One (mgr1@alice.dev)'
    );
    expect(screen.getByLabelText(/Start Date/i)).toHaveValue('2026-07-10');
    expect(screen.getByLabelText(/End Date/i)).toHaveValue('2026-08-10');

    fireEvent.change(screen.getByLabelText(/Project Name/i), {
      target: { value: 'Project Alice Updated' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    expect(
      screen.queryByRole('checkbox', { name: /Create an initial sprint/i })
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    await waitFor(() => {
      expect(updateProject).toHaveBeenCalledWith(
        'proj-123',
        {
          name: 'Project Alice Updated',
          key: 'ALICE',
          description: 'Project description details',
          owner_id: 'user-mgr-1',
          start_date: '2026-07-10',
          end_date: '2026-08-10',
          status: 'active',
          attributes_config: null,
          workflow_config: {
            work_item_types: buildDefaultProjectTypeDefs(),
          },
          jira_connection_id: null,
          jira_project_key: null,
          github_repo: null,
          github_connection_id: null,
          github_token: null,
        },
        '2026-07-09T10:00:00Z'
      );
    });

    expect(
      await screen.findByText(/Project "Project Alice Updated" updated/i)
    ).toBeInTheDocument();
    expect(onProjectUpdated).toHaveBeenCalledWith({
      ...mockProject,
      name: 'Project Alice Updated',
    });
    expect(clearProjectCreationDraft).not.toHaveBeenCalled();
  });

  it('shows an empty create form when no saved draft exists', async () => {
    render(<ProjectForm users={mockUsers} currentUserId="user-admin" />);

    await waitFor(() => {
      expect(readProjectCreationDraft).toHaveBeenCalledWith('user-admin');
    });
    expect(
      screen.queryByText('Resume saved project draft?')
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Project Name/i)).toHaveValue('');
    expect(screen.getByLabelText(/Project Key/i)).toHaveValue('');
  });

  it('restores all draft sections, the saved step, and Jira layout state', async () => {
    const onJiraImportToggle = vi.fn();
    vi.mocked(readProjectCreationDraft).mockReturnValue(
      mockProjectCreationDraft
    );
    mockJiraApiFetch();
    const view = render(
      <ProjectForm
        users={mockUsers}
        currentUserId="user-admin"
        onJiraImportToggle={onJiraImportToggle}
      />
    );

    fireEvent.click(
      await screen.findByRole('button', { name: 'Resume Draft' })
    );

    expect(
      screen.getByRole('checkbox', { name: /Create an initial team/i })
    ).toBeChecked();
    expect(
      screen.getByRole('radio', { name: /Mark Manager One as owner/i })
    ).toBeChecked();
    expect(screen.getByLabelText(/Team Name/i)).toHaveValue('Restored Team');
    expect(screen.getByLabelText(/^Description$/i)).toHaveValue(
      'Restored team description'
    );
    expect(screen.getByLabelText(/Technology Stack/i)).toHaveValue(
      'TypeScript'
    );
    expect(screen.getByLabelText(/Team Manager/i)).toHaveValue(
      'Manager Two (mgr2@alice.dev)'
    );
    expect(
      screen.getByRole('checkbox', {
        name: /Member User \(member@alice\.dev\)/i,
      })
    ).toBeChecked();

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(
      screen.getByRole('checkbox', { name: /Create an initial sprint/i })
    ).toBeChecked();
    expect(screen.getByLabelText(/Sprint Name/i)).toHaveValue(
      'Restored Sprint'
    );
    expect(screen.getByLabelText(/Sprint Goal/i)).toHaveValue(
      'Restore the saved work'
    );
    expect(screen.getByLabelText(/Sprint Start Date/i)).toHaveValue(
      '2099-09-01'
    );
    expect(screen.getByLabelText(/Sprint End Date/i)).toHaveValue('2099-09-14');

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('radio', { name: /^GitHub$/i })).toBeChecked();
    expect(screen.getByLabelText(/GitHub Repository URL/i)).toHaveValue(
      'https://github.com/octocat/hello-world'
    );
    expect(screen.queryByLabelText(/Personal Access Token/i)).toBeNull();
    expect(screen.getByRole('radio', { name: /^Jira$/i })).toBeChecked();
    await waitFor(() => {
      const jiraSelects = screen.getAllByTestId('ui-select');
      expect(jiraSelects[0]).toHaveValue('conn-1');
      expect(jiraSelects[1]).toHaveValue('TEST');
    });
    expect(screen.getByText('AI agents')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByText('Work-Item Types')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Epic')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Story')).toBeInTheDocument();
    expect(screen.queryByDisplayValue('Feature')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByLabelText(/Project Name/i)).toHaveValue(
      'Restored Project'
    );
    expect(screen.getByLabelText(/Project Key/i)).toHaveValue('RESTORE');
    expect(screen.getByLabelText(/^Description$/i)).toHaveValue(
      'Restored project description'
    );
    expect(screen.queryByLabelText(/Project Owner/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Start Date/i)).toHaveValue('2099-09-01');
    expect(screen.getByLabelText(/End Date/i)).toHaveValue('2099-10-01');
    expect(onJiraImportToggle).toHaveBeenCalledWith(true);

    fireEvent.change(screen.getByLabelText(/Project Name/i), {
      target: { value: 'Edited Restored Project' },
    });
    view.rerender(
      <ProjectForm
        users={mockUsers}
        currentUserId="user-admin"
        onJiraImportToggle={onJiraImportToggle}
      />
    );
    expect(screen.getByLabelText(/Project Name/i)).toHaveValue(
      'Edited Restored Project'
    );
    expect(readProjectCreationDraft).toHaveBeenCalledOnce();
  });

  it('starts fresh only after explicitly clearing the saved draft', async () => {
    const onJiraImportToggle = vi.fn();
    vi.mocked(readProjectCreationDraft).mockReturnValue(
      mockProjectCreationDraft
    );
    render(
      <ProjectForm
        users={mockUsers}
        currentUserId="user-admin"
        onJiraImportToggle={onJiraImportToggle}
      />
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Start Fresh' }));

    expect(clearProjectCreationDraft).toHaveBeenCalledWith('user-admin');
    expect(
      screen.queryByText('Resume saved project draft?')
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Project Name/i)).toHaveValue('');
    expect(screen.getByLabelText(/Project Key/i)).toHaveValue('');
    expect(screen.getByLabelText(/Start Date/i)).not.toHaveValue('');
    expect(onJiraImportToggle).toHaveBeenCalledWith(false);
  });

  it('removes unavailable saved user references without substituting users', async () => {
    vi.mocked(readProjectCreationDraft).mockReturnValue({
      ...mockProjectCreationDraft,
      basicInfo: {
        ...mockProjectCreationDraft.basicInfo,
        selectedOwnerId: 'missing-owner',
      },
      team: {
        ...mockProjectCreationDraft.team,
        teamManagerId: 'missing-manager',
        teamMemberIds: ['user-member', 'missing-member'],
        projectMemberIds: ['missing-owner'],
      },
    });
    render(<ProjectForm users={mockUsers} currentUserId="user-admin" />);

    fireEvent.click(
      await screen.findByRole('button', { name: 'Resume Draft' })
    );

    expect(screen.getByLabelText(/Team Manager/i)).toHaveValue('');
    expect(
      screen.getByRole('checkbox', {
        name: /Member User \(member@alice\.dev\)/i,
      })
    ).toBeChecked();
    expect(
      screen.getByText(/Some saved users are no longer available/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Create Project/i }));

    expect(
      await screen.findByText('Select at least one project member.')
    ).toBeInTheDocument();
    expect(
      screen.getByRole('radio', { name: /Mark Manager One as owner/i })
    ).not.toBeChecked();
    expect(createProject).not.toHaveBeenCalled();
  });

  it('revalidates restored dates before creating a project', async () => {
    vi.mocked(readProjectCreationDraft).mockReturnValue({
      ...mockProjectCreationDraft,
      basicInfo: {
        ...mockProjectCreationDraft.basicInfo,
        startDate: '2020-01-01',
        endDate: '2020-02-01',
      },
    });
    render(<ProjectForm users={mockUsers} currentUserId="user-admin" />);

    fireEvent.click(
      await screen.findByRole('button', { name: 'Resume Draft' })
    );
    fireEvent.click(screen.getByRole('button', { name: /Create Project/i }));

    expect(
      await screen.findByText('Start Date cannot be a past date.')
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Start Date/i)).toHaveValue('2020-01-01');
    expect(createProject).not.toHaveBeenCalled();
  });

  it('closes an untouched create form without confirmation', () => {
    const onClose = vi.fn();
    render(<ProjectForm users={mockUsers} onClose={onClose} />);

    const closeBtn = screen.getByRole('button', { name: /Close modal/i });
    fireEvent.click(closeBtn);

    expect(onClose).toHaveBeenCalled();
    expect(screen.queryByText('Save project draft?')).not.toBeInTheDocument();
    expect(clearProjectCreationDraft).not.toHaveBeenCalled();
  });

  it('keeps entered values when Cancel is followed by Keep Editing', () => {
    const onClose = vi.fn();
    render(
      <ProjectForm
        users={mockUsers}
        currentUserId="user-admin"
        onClose={onClose}
      />
    );

    fireEvent.change(screen.getByLabelText(/Project Name/i), {
      target: { value: 'Draft Project' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.getByText('Save project draft?')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Keep Editing' }));

    expect(screen.queryByText('Save project draft?')).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Project Name/i)).toHaveValue('Draft Project');
    expect(onClose).not.toHaveBeenCalled();
  });

  it.each([1, 2, 3, 4] as const)(
    'saves a draft from wizard step %i',
    async (currentStep) => {
      const onClose = vi.fn();
      render(
        <ProjectForm
          users={mockUsers}
          currentUserId="user-admin"
          onClose={onClose}
        />
      );

      await fillStep1Basics();
      await advanceCreateFormToStep(currentStep);
      fireEvent.click(screen.getByRole('button', { name: /Close modal/i }));
      fireEvent.click(screen.getByRole('button', { name: 'Save as Draft' }));

      expect(saveProjectCreationDraft).toHaveBeenCalledWith(
        'user-admin',
        expect.objectContaining({ currentStep })
      );
      expect(onClose).toHaveBeenCalledOnce();
    }
  );

  it('saves all wizard sections and the current step before closing', async () => {
    const onClose = vi.fn();
    render(
      <ProjectForm
        users={mockUsers}
        currentUserId="user-admin"
        onClose={onClose}
      />
    );

    await fillStep1Basics();
    await advanceCreateFormToTeamStep();
    fireEvent.click(screen.getByRole('button', { name: /Close modal/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Save as Draft' }));

    expect(saveProjectCreationDraft).toHaveBeenCalledWith(
      'user-admin',
      expect.objectContaining({
        version: 5,
        currentStep: 5,
        basicInfo: expect.objectContaining({
          name: 'Project Alice',
          key: 'alice',
          selectedOwnerId: '',
        }),
        imports: {
          importFromJira: false,
          jiraConnectionId: '',
          jiraProjectKey: '',
        },
        sourceControl: {
          enableGithub: false,
          githubOwner: '',
          githubRepoName: '',
        },
        integrations: {
          aiBindingIds: [],
          defaultAiIntegrationId: null,
        },
        sprint: {
          createInitialSprint: false,
          sprintName: '',
          sprintGoal: '',
          sprintStartDate: '',
          sprintEndDate: '',
        },
        team: {
          createInitialTeam: false,
          teamName: '',
          teamDescription: '',
          teamManagerId: '',
          teamTechStack: '',
          teamMemberIds: [],
          projectMemberIds: [],
        },
      })
    );
    const savedDraft = vi.mocked(saveProjectCreationDraft).mock.calls[0]?.[1];
    expect(savedDraft).not.toHaveProperty('sourceControl.githubToken');
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('keeps the form open and shows an error when draft storage fails', () => {
    const onClose = vi.fn();
    vi.mocked(saveProjectCreationDraft).mockReturnValue(false);
    render(
      <ProjectForm
        users={mockUsers}
        currentUserId="user-admin"
        onClose={onClose}
      />
    );

    fireEvent.change(screen.getByLabelText(/Project Name/i), {
      target: { value: 'Draft Project' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Close modal/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Save as Draft' }));

    expect(
      screen.getByText(/Unable to save the draft. Please keep editing/i)
    ).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText('Save project draft?')).toBeInTheDocument();
  });

  it('does not try to save a draft without a current user', () => {
    const onClose = vi.fn();
    render(<ProjectForm users={mockUsers} onClose={onClose} />);

    fireEvent.change(screen.getByLabelText(/Project Name/i), {
      target: { value: 'Draft Project' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Close modal/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Save as Draft' }));

    expect(screen.getByText(/no user was found/i)).toBeInTheDocument();
    expect(saveProjectCreationDraft).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('clears a saved draft and closes when changes are discarded', () => {
    const onClose = vi.fn();
    render(
      <ProjectForm
        users={mockUsers}
        currentUserId="user-admin"
        onClose={onClose}
      />
    );

    fireEvent.change(screen.getByLabelText(/Project Name/i), {
      target: { value: 'Draft Project' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Close modal/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Discard Changes' }));

    expect(clearProjectCreationDraft).toHaveBeenCalledWith('user-admin');
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('auto-resumes a saved draft when the preference is enabled', async () => {
    writeProjectCreationDraftAuto('user-admin', true);
    vi.mocked(readProjectCreationDraft).mockReturnValue(
      mockProjectCreationDraft
    );

    render(
      <ProjectForm
        users={mockUsers}
        currentUserId="user-admin"
        onJiraImportToggle={vi.fn()}
      />
    );

    expect(
      await screen.findByRole('checkbox', {
        name: /Create an initial team/i,
      })
    ).toBeChecked();
    expect(screen.getByLabelText(/Team Name/i)).toHaveValue('Restored Team');
    expect(
      screen.queryByText('Resume saved project draft?')
    ).not.toBeInTheDocument();
  });

  it('auto-saves and closes without a draft prompt when the preference is enabled', async () => {
    writeProjectCreationDraftAuto('user-admin', true);
    const onClose = vi.fn();
    render(
      <ProjectForm
        users={mockUsers}
        currentUserId="user-admin"
        onClose={onClose}
      />
    );

    await fillStep1Basics();
    fireEvent.click(screen.getByRole('button', { name: /Close modal/i }));

    expect(screen.queryByText('Save project draft?')).not.toBeInTheDocument();
    expect(saveProjectCreationDraft).toHaveBeenCalledWith(
      'user-admin',
      expect.objectContaining({
        basicInfo: expect.objectContaining({
          name: 'Project Alice',
          key: 'alice',
        }),
      })
    );
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('keeps the existing close behavior in edit mode', () => {
    const onClose = vi.fn();
    render(
      <ProjectForm
        users={mockUsers}
        projectToEdit={mockProject}
        currentUserId="user-admin"
        onClose={onClose}
      />
    );

    fireEvent.change(screen.getByLabelText(/Project Name/i), {
      target: { value: 'Edited Project' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Close modal/i }));

    expect(onClose).toHaveBeenCalledOnce();
    expect(screen.queryByText('Save project draft?')).not.toBeInTheDocument();
    expect(saveProjectCreationDraft).not.toHaveBeenCalled();
    expect(readProjectCreationDraft).not.toHaveBeenCalled();
  });

  it('shows Jira OAuth fields when Jira radio is selected with an existing connection', async () => {
    mockJiraApiFetch();

    render(<ProjectForm users={mockUsers} />);
    await fillStep1Basics();
    await advanceCreateFormToIntegrationsStep();

    fireEvent.click(screen.getByRole('radio', { name: /^Jira$/i }));

    expect(
      await screen.findByRole('button', { name: /Connect Jira/i })
    ).toBeInTheDocument();

    const selects = await screen.findAllByTestId('ui-select');
    expect(selects.length).toBeGreaterThanOrEqual(1);

    fireEvent.change(selects[0]!, { target: { value: 'conn-1' } });

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith(
        '/api/jira/connections/conn-1/projects'
      );
    });

    const projectSelect = (await screen.findAllByTestId('ui-select'))[1]!;
    fireEvent.change(projectSelect, { target: { value: 'TEST' } });
    expect(projectSelect).toHaveValue('TEST');
  });

  it('shows Jira and GitHub on the Integrations step without creating the project', async () => {
    mockJiraApiFetch();
    vi.mocked(createProject).mockResolvedValue({
      accepted: true,
      message: "Project creation started. You'll be notified when it's ready.",
      correlationId: 'corr-1',
    });

    render(<ProjectForm users={mockUsers} />);
    await fillStep1Basics();
    await advanceCreateFormToIntegrationsStep();

    fireEvent.click(screen.getByRole('radio', { name: /^Jira$/i }));
    const selects = await screen.findAllByTestId('ui-select');
    fireEvent.change(selects[0]!, { target: { value: 'conn-1' } });
    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith(
        '/api/jira/connections/conn-1/projects'
      );
    });
    fireEvent.change((await screen.findAllByTestId('ui-select'))[1]!, {
      target: { value: 'TEST' },
    });

    expect(
      screen.getByRole('radio', { name: /^GitHub$/i })
    ).toBeInTheDocument();
    expect(screen.getByText('AI agents')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Next/i })).toBeInTheDocument();
    expect(createProject).not.toHaveBeenCalled();
  });

  it('accepts project creation with Jira linked and defers import to Integrations', async () => {
    mockJiraApiFetch({ importedCount: 2 });
    vi.mocked(createProject).mockResolvedValue({
      accepted: true,
      message: "Project creation started. You'll be notified when it's ready.",
      correlationId: 'corr-1',
    });

    const onSuccess = vi.fn();
    render(<ProjectForm users={mockUsers} onSuccess={onSuccess} />);

    await fillStep1Basics();
    await advanceCreateFormToIntegrationsStep();

    fireEvent.click(screen.getByRole('radio', { name: /^Jira$/i }));

    const selects = await screen.findAllByTestId('ui-select');
    fireEvent.change(selects[0]!, { target: { value: 'conn-1' } });

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith(
        '/api/jira/connections/conn-1/projects'
      );
    });

    const projectSelect = (await screen.findAllByTestId('ui-select'))[1]!;
    fireEvent.change(projectSelect, { target: { value: 'TEST' } });

    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    await screen.findByRole('checkbox', { name: /Create an initial sprint/i });
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    await screen.findByRole('checkbox', { name: /Create an initial team/i });
    selectProjectOwnerOnMembersStep();
    fireEvent.click(screen.getByRole('button', { name: /Create Project/i }));

    await waitFor(() => {
      expect(createProject).toHaveBeenCalledWith(
        expect.objectContaining({
          jira_connection_id: 'conn-1',
          jira_project_key: 'TEST',
        })
      );
    });

    expect(apiFetch).not.toHaveBeenCalledWith(
      '/api/projects/proj-123/jira/import',
      expect.anything()
    );
    expect(await screen.findByText(/Integrations tab/i)).toBeInTheDocument();
  });

  it('submits project creation with GitHub Repository URL when GitHub is enabled', async () => {
    vi.mocked(createProject).mockResolvedValue({
      accepted: true,
      message: "Project creation started. You'll be notified when it's ready.",
      correlationId: 'corr-1',
    });

    render(<ProjectForm users={mockUsers} />);

    await fillStep1Basics();
    await advanceCreateFormToIntegrationsStep();

    fireEvent.click(screen.getByRole('radio', { name: /^GitHub$/i }));

    fireEvent.change(screen.getByLabelText(/GitHub Repository URL/i), {
      target: { value: 'https://github.com/facebook/react' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    await screen.findByRole('checkbox', { name: /Create an initial sprint/i });
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    await screen.findByRole('checkbox', { name: /Create an initial team/i });
    selectProjectOwnerOnMembersStep();
    fireEvent.click(screen.getByRole('button', { name: /Create Project/i }));

    await waitFor(() => {
      expect(createProject).toHaveBeenCalledWith(
        expect.objectContaining({
          github_repo: 'facebook/react',
          github_token: null,
        })
      );
    });
  });

  it('renders Connect GitHub button and not connected status when no OAuth connection exists', async () => {
    render(<ProjectForm users={mockUsers} />);

    await fillStep1Basics();
    await advanceCreateFormToIntegrationsStep();

    fireEvent.click(screen.getByRole('radio', { name: /^GitHub$/i }));

    expect(
      await screen.findByText(/Status: Not connected/i)
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Connect GitHub/i })
    ).toBeInTheDocument();
    expect(
      screen.queryByLabelText(/Personal Access Token/i)
    ).not.toBeInTheDocument();
  });

  it('displays authenticated GitHub account identity and status when OAuth is connected', async () => {
    mockJiraApiFetch({
      connections: [],
      githubConnections: [mockGithubConnection],
    });

    render(<ProjectForm users={mockUsers} />);

    await fillStep1Basics();
    await advanceCreateFormToIntegrationsStep();

    fireEvent.click(screen.getByRole('radio', { name: /^GitHub$/i }));

    expect(await screen.findByText('@octocat')).toBeInTheDocument();
    expect(screen.getByText('Connected')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Reconnect/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Disconnect/i })
    ).toBeInTheDocument();
  });

  it('automatically splits GitHub Repository URL into owner and repository name', async () => {
    vi.mocked(createProject).mockResolvedValue({
      accepted: true,
      message: "Project creation started. You'll be notified when it's ready.",
      correlationId: 'corr-1',
    });

    render(<ProjectForm users={mockUsers} />);

    await fillStep1Basics();
    await advanceCreateFormToIntegrationsStep();

    fireEvent.click(screen.getByRole('radio', { name: /^GitHub$/i }));

    fireEvent.change(screen.getByLabelText(/GitHub Repository URL/i), {
      target: { value: 'https://github.com/facebook/react.git' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    await screen.findByRole('checkbox', { name: /Create an initial sprint/i });
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    await screen.findByRole('checkbox', { name: /Create an initial team/i });
    selectProjectOwnerOnMembersStep();
    fireEvent.click(screen.getByRole('button', { name: /Create Project/i }));

    await waitFor(() => {
      expect(createProject).toHaveBeenCalledWith(
        expect.objectContaining({
          github_repo: 'facebook/react',
        })
      );
    });
  });

  it('omits blank github_token on edit so existing PAT is unchanged', async () => {
    const onProjectUpdated = vi.fn();
    const projectWithGithub = {
      ...mockProject,
      github_repo: 'facebook/react',
      has_github_token: true,
    };
    vi.mocked(updateProject).mockResolvedValue(projectWithGithub);

    render(
      <ProjectForm
        projectToEdit={projectWithGithub}
        users={mockUsers}
        onProjectUpdated={onProjectUpdated}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    await waitFor(() => {
      expect(updateProject).toHaveBeenCalledWith(
        'proj-123',
        expect.objectContaining({
          github_repo: 'facebook/react',
          github_token: undefined,
        }),
        '2026-07-09T10:00:00Z'
      );
    });
  });

  it('validates that end date cannot be a past date during creation', async () => {
    render(<ProjectForm users={mockUsers} />);

    fireEvent.change(screen.getByLabelText(/Project Name/i), {
      target: { value: 'Project Alice' },
    });
    fireEvent.change(screen.getByLabelText(/Project Key/i), {
      target: { value: 'ALICE' },
    });

    const pastDate = new Date();
    pastDate.setFullYear(pastDate.getFullYear() - 1);
    const pastDateStr = pastDate.toISOString().split('T')[0];

    fireEvent.change(screen.getByLabelText(/End Date/i), {
      target: { value: pastDateStr },
    });

    const nextBtn = screen.getByRole('button', { name: /Next/i });
    fireEvent.click(nextBtn);

    expect(
      await screen.findByText(/End Date cannot be a past date/i)
    ).toBeInTheDocument();
  });

  it('validates that end date cannot be before start date', async () => {
    render(<ProjectForm users={mockUsers} />);

    fireEvent.change(screen.getByLabelText(/Project Name/i), {
      target: { value: 'Project Alice' },
    });
    fireEvent.change(screen.getByLabelText(/Project Key/i), {
      target: { value: 'ALICE' },
    });

    const futureDate = new Date();
    futureDate.setFullYear(futureDate.getFullYear() + 1);
    const futureDateStr = futureDate.toISOString().split('T')[0];

    const earlierDate = new Date(futureDate);
    earlierDate.setDate(futureDate.getDate() - 1);
    const earlierDateStr = earlierDate.toISOString().split('T')[0];

    fireEvent.change(screen.getByLabelText(/Start Date/i), {
      target: { value: futureDateStr },
    });
    fireEvent.change(screen.getByLabelText(/End Date/i), {
      target: { value: earlierDateStr },
    });

    const nextBtn = screen.getByRole('button', { name: /Next/i });
    fireEvent.click(nextBtn);

    expect(
      await screen.findByText(/End Date must be on or after the Start Date/i)
    ).toBeInTheDocument();
  });

  it('validates that changed start date in edit mode cannot be a past date', async () => {
    const onProjectUpdated = vi.fn();
    render(
      <ProjectForm
        projectToEdit={mockProject}
        users={mockUsers}
        onProjectUpdated={onProjectUpdated}
      />
    );

    const pastDate = new Date();
    pastDate.setFullYear(pastDate.getFullYear() - 1);
    const pastDateStr = pastDate.toISOString().split('T')[0];

    fireEvent.change(screen.getByLabelText(/Start Date/i), {
      target: { value: pastDateStr },
    });

    const nextBtn = screen.getByRole('button', { name: /Next/i });
    fireEvent.click(nextBtn);

    expect(
      await screen.findByText(/Start Date cannot be a past date/i)
    ).toBeInTheDocument();
  });

  it('validates that changed end date in edit mode cannot be a past date', async () => {
    const onProjectUpdated = vi.fn();
    render(
      <ProjectForm
        projectToEdit={mockProject}
        users={mockUsers}
        onProjectUpdated={onProjectUpdated}
      />
    );

    const pastDate = new Date();
    pastDate.setFullYear(pastDate.getFullYear() - 1);
    const pastDateStr = pastDate.toISOString().split('T')[0];

    fireEvent.change(screen.getByLabelText(/End Date/i), {
      target: { value: pastDateStr },
    });

    const nextBtn = screen.getByRole('button', { name: /Next/i });
    fireEvent.click(nextBtn);

    expect(
      await screen.findByText(/End Date cannot be a past date/i)
    ).toBeInTheDocument();
  });

  it('allows saving in edit mode if existing past dates are not changed', async () => {
    const onProjectUpdated = vi.fn();
    vi.mocked(updateProject).mockResolvedValue({
      ...mockProject,
      name: 'Project Alice Updated',
    });

    const oldProject = {
      ...mockProject,
      start_date: '2020-01-01',
      end_date: '2020-02-01',
    };

    render(
      <ProjectForm
        projectToEdit={oldProject}
        users={mockUsers}
        onProjectUpdated={onProjectUpdated}
      />
    );

    fireEvent.change(screen.getByLabelText(/Project Name/i), {
      target: { value: 'Project Alice Updated' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    await waitFor(() => {
      expect(updateProject).toHaveBeenCalled();
    });
  });
});
