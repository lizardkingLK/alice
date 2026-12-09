import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  selectSingleMock,
  findByIdMock,
  findByKeyMock,
  listMembersMock,
  addMemberMock,
  ensureOwnerIsMemberMock,
  removeMemberMock,
  createMock,
  updateMock,
  deleteMock,
  migrateWorkItemTypesAndPruneHierarchyMock,
  previewWorkItemTypeRemovalMock,
  applyWorkItemTypeRemovalStrategiesMock,
  listAccessibleProjectIdsMock,
  listAccessibleSummariesMock,
  getDetailByIdMock,
  usersFindManyMock,
  integrationFindFirstMock,
  teamFindFirstMock,
  notificationsCreateMock,
  findUserByIdMock,
  sendProjectMemberEmailMock,
  projectBindingsFindManyMock,
  projectManagementConnectionFindFirstMock,
  versionControlFindFirstMock,
} = vi.hoisted(() => {
  process.env.GITHUB_ACTIONS = 'true';
  return {
    selectSingleMock: vi.fn(),
    findByIdMock: vi.fn(),
    findByKeyMock: vi.fn(),
    listMembersMock: vi.fn(),
    addMemberMock: vi.fn(),
    ensureOwnerIsMemberMock: vi.fn(),
    removeMemberMock: vi.fn(),
    createMock: vi.fn(),
    updateMock: vi.fn(),
    deleteMock: vi.fn(),
    migrateWorkItemTypesAndPruneHierarchyMock: vi.fn(),
    previewWorkItemTypeRemovalMock: vi.fn(),
    applyWorkItemTypeRemovalStrategiesMock: vi.fn(),
    listAccessibleProjectIdsMock: vi.fn(),
    listAccessibleSummariesMock: vi.fn(),
    getDetailByIdMock: vi.fn(),
    usersFindManyMock: vi.fn(),
    integrationFindFirstMock: vi.fn(),
    teamFindFirstMock: vi.fn(),
    notificationsCreateMock: vi.fn(),
    findUserByIdMock: vi.fn(),
    sendProjectMemberEmailMock: vi.fn(),
    projectBindingsFindManyMock: vi.fn(),
    projectManagementConnectionFindFirstMock: vi.fn(),
    versionControlFindFirstMock: vi.fn(),
  };
});

vi.mock('../../src/lib/supabase', () => ({
  supabase: {
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          single: selectSingleMock,
        })),
      })),
    })),
  },
}));

vi.mock('../../src/lib/prisma', () => ({
  prisma: {
    users: { findMany: usersFindManyMock },
    integrations: { findFirst: integrationFindFirstMock },
    teams: { findFirst: teamFindFirstMock },
    notifications: { create: notificationsCreateMock },
    project_integration_bindings: { findMany: projectBindingsFindManyMock },
    project_management_connections: {
      findFirst: projectManagementConnectionFindFirstMock,
    },
    version_control_connections: { findFirst: versionControlFindFirstMock },
  },
}));

import { buildDefaultProjectTypeDefs } from '@repo/types';
import {
  CreateProjectInput,
  ProjectTeamValidationError,
  ProjectsService,
} from '../../src/routes/api/projects/projects.service';
import type { ProjectsRepository } from '../../src/routes/api/projects/projects.repository';

const mockProject = {
  id: 'project-1',
  name: 'Alice Project',
  key: 'ALICE',
  description: 'A project description',
  status: 'active' as const,
  start_date: '2026-01-01',
  end_date: '2026-12-31',
  owner_id: 'user-manager',
  created_by: 'user-admin',
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
  deleted_at: null,
  jira_project_key: null,
  jira_connection_id: null,
  github_repo: null,
  github_token: null,
  figma_url: null,
  logo_url: null,
  cover_picture: null,
};

const boardConfig = {
  version: '1' as const,
  columns: [
    { id: 'new', name: 'New', status: 'New' as const },
    { id: 'todo', name: 'Ready', status: 'ToDo' as const },
    { id: 'doing', name: 'Doing', status: 'InProgress' as const },
    { id: 'testing', name: 'Testing', status: 'Testing' as const },
    { id: 'done', name: 'Done', status: 'Done' as const },
  ],
};

describe('ProjectsService backend tests', () => {
  const projectsRepository = {
    findById: findByIdMock,
    findByKey: findByKeyMock,
    listMembers: listMembersMock,
    addMember: addMemberMock,
    ensureOwnerIsMember: ensureOwnerIsMemberMock,
    removeMember: removeMemberMock,
    create: createMock,
    update: updateMock,
    delete: deleteMock,
    migrateWorkItemTypesAndPruneHierarchy:
      migrateWorkItemTypesAndPruneHierarchyMock,
    previewWorkItemTypeRemoval: previewWorkItemTypeRemovalMock,
    applyWorkItemTypeRemovalStrategies: applyWorkItemTypeRemovalStrategiesMock,
    listAccessibleProjectIds: listAccessibleProjectIdsMock,
    listAccessibleSummaries: listAccessibleSummariesMock,
    getDetailById: getDetailByIdMock,
  } as unknown as ProjectsRepository;

  const usersRepository = { findById: findUserByIdMock };
  const projectMemberEmailSender = { send: sendProjectMemberEmailMock };
  const service = new ProjectsService(
    projectsRepository,
    usersRepository,
    projectMemberEmailSender
  );

  const createProjectInput = (
    overrides: Partial<CreateProjectInput> = {}
  ): CreateProjectInput => ({
    name: 'Alice Project',
    key: 'ALICE',
    description: 'A project description',
    status: 'active',
    start_date: '2026-01-01',
    end_date: '2026-12-31',
    owner_id: 'user-manager',
    jira_project_key: null,
    jira_connection_id: null,
    github_repo: null,
    github_token: null,
    ...overrides,
  });

  beforeEach(() => {
    vi.clearAllMocks();
    listAccessibleProjectIdsMock.mockResolvedValue([mockProject.id]);
    projectBindingsFindManyMock.mockResolvedValue([]);
    projectManagementConnectionFindFirstMock.mockResolvedValue(null);
  });

  function mockActorRole(role: 'admin' | 'manager' | 'member' | null) {
    if (!role) {
      selectSingleMock.mockResolvedValue({
        data: null,
        error: new Error('User not found'),
      });
    } else {
      selectSingleMock.mockResolvedValue({ data: { role }, error: null });
    }
  }

  describe('enqueueCreateProject', () => {
    it('accepts create and notifies when background create succeeds', async () => {
      mockActorRole('admin');
      findByKeyMock.mockResolvedValue(null);
      createMock.mockResolvedValue(mockProject);
      notificationsCreateMock.mockResolvedValue({});
      findUserByIdMock.mockResolvedValueOnce({
        id: 'user-admin',
        name: 'Admin User',
        email: 'admin@example.com',
      });
      sendProjectMemberEmailMock.mockResolvedValue(undefined);

      const accepted = await service.enqueueCreateProject(
        'user-admin',
        createProjectInput()
      );

      expect(accepted.correlationId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
      );
      expect(accepted.message).toMatch(/notified/i);

      await vi.waitFor(() => {
        expect(createMock).toHaveBeenCalled();
        expect(notificationsCreateMock).toHaveBeenCalledWith({
          data: expect.objectContaining({
            user_id: 'user-admin',
            type: 'project_created',
            related_item_id: mockProject.id,
            message: `Project [**${mockProject.name}**](/projects/${mockProject.id}) is ready`,
          }),
        });
        expect(sendProjectMemberEmailMock).toHaveBeenCalledWith(
          expect.objectContaining({
            to: 'admin@example.com',
            subject: 'Added to Alice Project on Alice',
          })
        );
      });
      expect(createMock.mock.invocationCallOrder[0]).toBeLessThan(
        sendProjectMemberEmailMock.mock.invocationCallOrder[0]!
      );
    });

    it('does not send create_failed when create succeeds but notify fails', async () => {
      mockActorRole('admin');
      findByKeyMock.mockResolvedValue(null);
      createMock.mockResolvedValue(mockProject);
      notificationsCreateMock.mockRejectedValue(
        new Error('invalid enum value')
      );
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      await service.enqueueCreateProject('user-admin', createProjectInput());

      await vi.waitFor(() => {
        expect(createMock).toHaveBeenCalled();
        expect(notificationsCreateMock).toHaveBeenCalledTimes(1);
        expect(errorSpy).toHaveBeenCalledWith(
          expect.stringContaining('success notification failed'),
          expect.any(Error)
        );
      });

      expect(notificationsCreateMock).toHaveBeenCalledWith({
        data: expect.objectContaining({
          type: 'project_created',
          related_item_id: mockProject.id,
        }),
      });

      errorSpy.mockRestore();
    });
  });

  describe('createProject', () => {
    it('creates project successfully as administrator', async () => {
      mockActorRole('admin');
      findByKeyMock.mockResolvedValue(null);
      createMock.mockResolvedValue(mockProject);
      findUserByIdMock.mockResolvedValueOnce({
        id: 'user-admin',
        name: 'Admin User',
        email: 'admin@example.com',
      });
      sendProjectMemberEmailMock.mockResolvedValue(undefined);

      const input = createProjectInput();

      const result = await service.createProject('user-admin', input);

      expect(findByKeyMock).toHaveBeenCalledWith('ALICE');
      expect(createMock).toHaveBeenCalledWith(
        {
          ...input,
          workflow_config: {
            work_item_types: buildDefaultProjectTypeDefs(),
          },
        },
        'user-admin'
      );
      expect(result).toEqual(mockProject);
      expect(sendProjectMemberEmailMock).toHaveBeenCalledWith(
        expect.objectContaining({ to: 'admin@example.com' })
      );
      expect(createMock.mock.invocationCallOrder[0]).toBeLessThan(
        sendProjectMemberEmailMock.mock.invocationCallOrder[0]!
      );
    });

    it('creates project with configured work_item_types', async () => {
      mockActorRole('admin');
      findByKeyMock.mockResolvedValue(null);
      createMock.mockResolvedValue(mockProject);

      const input = createProjectInput({
        workflow_config: {
          work_item_types: buildDefaultProjectTypeDefs([
            'Epic',
            'Story',
            'Task',
            'Issue',
          ]),
        },
      });

      const result = await service.createProject('user-admin', input);

      expect(createMock).toHaveBeenCalledWith(
        {
          ...input,
          workflow_config: {
            work_item_types: buildDefaultProjectTypeDefs([
              'Epic',
              'Story',
              'Task',
              'Issue',
            ]),
          },
        },
        'user-admin'
      );
      expect(result).toEqual(mockProject);
    });

    it('preserves initial sprint data during project preparation', async () => {
      mockActorRole('admin');
      findByKeyMock.mockResolvedValue(null);
      createMock.mockResolvedValue(mockProject);
      const sprint = {
        name: 'Sprint 1',
        goal: 'Initial delivery',
        startDate: '2026-09-01',
        endDate: '2026-09-14',
      };
      const input = createProjectInput({ sprint });

      await service.createProject('user-admin', input);

      expect(createMock).toHaveBeenCalledWith(
        expect.objectContaining({ sprint }),
        'user-admin'
      );
    });

    it('validates and preserves initial team data', async () => {
      mockActorRole('admin');
      findByKeyMock.mockResolvedValue(null);
      createMock.mockResolvedValue(mockProject);
      usersFindManyMock.mockResolvedValue([
        {
          id: 'team-manager',
          role: 'manager',
          membership_status: 'active',
        },
        { id: 'team-member', role: 'member', membership_status: 'active' },
      ]);
      findUserByIdMock
        .mockResolvedValueOnce({
          id: 'user-admin',
          name: 'Admin User',
          email: 'admin@example.com',
        })
        .mockResolvedValueOnce({
          id: 'team-manager',
          name: 'Team Manager',
          email: 'manager@example.com',
        })
        .mockResolvedValueOnce({
          id: 'team-member',
          name: 'Team Member',
          email: 'member@example.com',
        });
      sendProjectMemberEmailMock.mockResolvedValue(undefined);
      const team = {
        name: 'Platform Team',
        description: null,
        manager_id: 'team-manager',
        tech_stack: null,
        status: 'active' as const,
        member_ids: ['team-member', 'team-member'],
      };

      await service.createProject('user-admin', createProjectInput({ team }));

      expect(usersFindManyMock).toHaveBeenCalledWith({
        where: {
          id: { in: ['team-manager', 'team-member'] },
          active: true,
          membership_status: { in: ['pending', 'active'] },
        },
        select: { id: true, role: true, membership_status: true },
      });
      expect(createMock).toHaveBeenCalledWith(
        expect.objectContaining({ team }),
        'user-admin'
      );
      expect(findUserByIdMock).toHaveBeenCalledTimes(3);
      expect(findUserByIdMock).not.toHaveBeenCalledWith('user-manager');
      expect(sendProjectMemberEmailMock).toHaveBeenCalledTimes(3);
      expect(
        sendProjectMemberEmailMock.mock.calls.map(([message]) => message.to)
      ).toEqual([
        'admin@example.com',
        'manager@example.com',
        'member@example.com',
      ]);
    });

    it('does not notify any member when project persistence fails', async () => {
      mockActorRole('admin');
      findByKeyMock.mockResolvedValue(null);
      createMock.mockRejectedValue(new Error('transaction rolled back'));

      await expect(
        service.createProject('user-admin', createProjectInput())
      ).rejects.toThrow('transaction rolled back');

      expect(findUserByIdMock).not.toHaveBeenCalled();
      expect(sendProjectMemberEmailMock).not.toHaveBeenCalled();
    });

    it('keeps the committed project when an initial member email fails', async () => {
      mockActorRole('admin');
      findByKeyMock.mockResolvedValue(null);
      createMock.mockResolvedValue(mockProject);
      findUserByIdMock.mockResolvedValueOnce({
        id: 'user-admin',
        name: 'Admin User',
        email: 'admin@example.com',
      });
      sendProjectMemberEmailMock.mockRejectedValueOnce(
        new Error('provider included admin@example.com in its error')
      );
      const consoleError = vi
        .spyOn(console, 'error')
        .mockImplementation(() => {});

      await expect(
        service.createProject('user-admin', createProjectInput())
      ).resolves.toEqual(mockProject);

      expect(consoleError).toHaveBeenCalledWith(
        'error. project member email notification failed'
      );
      expect(consoleError).not.toHaveBeenCalledWith(
        expect.stringContaining('admin@example.com')
      );
      consoleError.mockRestore();
    });

    it('rejects an inactive initial team manager', async () => {
      mockActorRole('admin');
      findByKeyMock.mockResolvedValue(null);
      usersFindManyMock.mockResolvedValue([]);

      await expect(
        service.createProject(
          'user-admin',
          createProjectInput({
            team: {
              name: 'Platform Team',
              manager_id: 'inactive-manager',
              status: 'active',
              member_ids: [],
            },
          })
        )
      ).rejects.toThrow(
        'Team manager and members must be active or invited users.'
      );

      expect(createMock).not.toHaveBeenCalled();
    });

    it('rejects an inactive selected team member', async () => {
      mockActorRole('admin');
      findByKeyMock.mockResolvedValue(null);
      usersFindManyMock.mockResolvedValue([
        {
          id: 'team-manager',
          role: 'manager',
          membership_status: 'active',
        },
      ]);

      const result = service.createProject(
        'user-admin',
        createProjectInput({
          team: {
            name: 'Platform Team',
            manager_id: 'team-manager',
            status: 'active',
            member_ids: ['inactive-member'],
          },
        })
      );

      await expect(result).rejects.toBeInstanceOf(ProjectTeamValidationError);
      await expect(result).rejects.toThrow(
        'Team manager and members must be active or invited users.'
      );
      expect(createMock).not.toHaveBeenCalled();
    });

    it('accepts a pending team member when the manager has finished signup', async () => {
      mockActorRole('admin');
      findByKeyMock.mockResolvedValue(null);
      createMock.mockResolvedValue(mockProject);
      usersFindManyMock.mockResolvedValue([
        {
          id: 'team-manager',
          role: 'manager',
          membership_status: 'active',
        },
        {
          id: 'membership-inactive-member',
          role: 'member',
          membership_status: 'pending',
        },
      ]);

      await service.createProject(
        'user-admin',
        createProjectInput({
          team: {
            name: 'Platform Team',
            manager_id: 'team-manager',
            status: 'active',
            member_ids: ['membership-inactive-member'],
          },
        })
      );

      expect(usersFindManyMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            membership_status: { in: ['pending', 'active'] },
          }),
        })
      );
      expect(createMock).toHaveBeenCalled();
    });

    it('rejects a team manager who has not finished signup', async () => {
      mockActorRole('admin');
      findByKeyMock.mockResolvedValue(null);
      usersFindManyMock.mockResolvedValue([
        {
          id: 'team-manager',
          role: 'manager',
          membership_status: 'pending',
        },
      ]);

      await expect(
        service.createProject(
          'user-admin',
          createProjectInput({
            team: {
              name: 'Platform Team',
              manager_id: 'team-manager',
              status: 'active',
              member_ids: [],
            },
          })
        )
      ).rejects.toThrow('Team manager must have finished signup.');
      expect(createMock).not.toHaveBeenCalled();
    });

    it('accepts an active administrator as the initial team manager', async () => {
      mockActorRole('admin');
      findByKeyMock.mockResolvedValue(null);
      createMock.mockResolvedValue(mockProject);
      usersFindManyMock.mockResolvedValue([
        { id: 'team-admin', role: 'admin', membership_status: 'active' },
      ]);
      const team = {
        name: 'Platform Team',
        manager_id: 'team-admin',
        status: 'active' as const,
        member_ids: [],
      };

      await service.createProject('user-admin', createProjectInput({ team }));

      expect(createMock).toHaveBeenCalledWith(
        expect.objectContaining({ team }),
        'user-admin'
      );
    });

    it('rejects an initial team manager without admin or manager role', async () => {
      mockActorRole('admin');
      findByKeyMock.mockResolvedValue(null);
      usersFindManyMock.mockResolvedValue([
        {
          id: 'member-manager',
          role: 'member',
          membership_status: 'active',
        },
      ]);

      await expect(
        service.createProject(
          'user-admin',
          createProjectInput({
            team: {
              name: 'Platform Team',
              manager_id: 'member-manager',
              status: 'active',
              member_ids: [],
            },
          })
        )
      ).rejects.toThrow('Team manager must have an admin or manager role.');

      expect(createMock).not.toHaveBeenCalled();
    });

    it('rejects creation for managers', async () => {
      mockActorRole('manager');

      const input = createProjectInput();

      await expect(
        service.createProject('user-manager', input)
      ).rejects.toThrow(
        'Unauthorized. Only administrators can create or permanently delete projects.'
      );

      expect(createMock).not.toHaveBeenCalled();
    });

    it('rejects creation for standard members', async () => {
      mockActorRole('member');

      const input = createProjectInput();

      await expect(service.createProject('user-member', input)).rejects.toThrow(
        'Unauthorized. Only administrators can create or permanently delete projects.'
      );

      expect(createMock).not.toHaveBeenCalled();
    });

    it('validates key uniqueness on creation', async () => {
      mockActorRole('admin');
      findByKeyMock.mockResolvedValue(mockProject);

      const input = createProjectInput();

      await expect(service.createProject('user-admin', input)).rejects.toThrow(
        'A project with the key "ALICE" already exists.'
      );

      expect(createMock).not.toHaveBeenCalled();
    });
  });

  describe('updateProject', () => {
    it('allows a manager to update a project they can access', async () => {
      mockActorRole('manager');
      updateMock.mockResolvedValue({ ...mockProject, name: 'Updated name' });

      await service.updateProject(
        'user-manager',
        mockProject.id,
        { name: 'Updated name' },
        mockProject.updated_at
      );

      expect(listAccessibleProjectIdsMock).toHaveBeenCalledWith('user-manager');
      expect(updateMock).toHaveBeenCalledWith(
        mockProject.id,
        { name: 'Updated name' },
        'user-manager',
        mockProject.updated_at
      );
    });

    it('rejects a manager before side effects when the project is inaccessible', async () => {
      mockActorRole('manager');
      listAccessibleProjectIdsMock.mockResolvedValue([]);

      await expect(
        service.updateProject(
          'user-manager',
          'other-project',
          { name: 'Changed by outsider', key: 'OTHER' },
          mockProject.updated_at
        )
      ).rejects.toThrow(
        'Unauthorized. You do not have permission to manage this project.'
      );

      expect(findByKeyMock).not.toHaveBeenCalled();
      expect(findByIdMock).not.toHaveBeenCalled();
      expect(previewWorkItemTypeRemovalMock).not.toHaveBeenCalled();
      expect(applyWorkItemTypeRemovalStrategiesMock).not.toHaveBeenCalled();
      expect(updateMock).not.toHaveBeenCalled();
      expect(ensureOwnerIsMemberMock).not.toHaveBeenCalled();
      expect(versionControlFindFirstMock).not.toHaveBeenCalled();
    });

    it.each([
      {
        action: 'change',
        figmaUrl: 'https://www.figma.com/design/other-file/Other',
      },
      { action: 'remove', figmaUrl: null },
    ] as const)(
      'does not allow a manager to $action another project Figma link',
      async ({ figmaUrl }) => {
        mockActorRole('manager');
        listAccessibleProjectIdsMock.mockResolvedValue([]);

        await expect(
          service.updateProject(
            'user-manager',
            'other-project',
            { figma_url: figmaUrl },
            mockProject.updated_at
          )
        ).rejects.toThrow(
          'Unauthorized. You do not have permission to manage this project.'
        );

        expect(updateMock).not.toHaveBeenCalled();
      }
    );

    it('allows an administrator to update a project they can access', async () => {
      mockActorRole('admin');
      updateMock.mockResolvedValue({ ...mockProject, name: 'Admin update' });

      await service.updateProject(
        'user-admin',
        mockProject.id,
        { name: 'Admin update' },
        mockProject.updated_at
      );

      expect(updateMock).toHaveBeenCalled();
    });

    it('does not give an administrator implicit access to every project', async () => {
      mockActorRole('admin');
      listAccessibleProjectIdsMock.mockResolvedValue([]);

      await expect(
        service.updateProject(
          'user-admin',
          'other-project',
          { name: 'Admin update' },
          mockProject.updated_at
        )
      ).rejects.toThrow(
        'Unauthorized. You do not have permission to manage this project.'
      );

      expect(updateMock).not.toHaveBeenCalled();
    });

    it.each(['manager', 'admin'] as const)(
      'allows a %s to save workflow configuration',
      async (role) => {
        mockActorRole(role);
        updateMock.mockResolvedValue({
          ...mockProject,
          workflow_config: boardConfig,
        });

        await service.updateProject(
          'actor-id',
          'project-1',
          { workflow_config: boardConfig },
          mockProject.updated_at
        );

        expect(updateMock).toHaveBeenCalledWith(
          'project-1',
          { workflow_config: boardConfig },
          'actor-id',
          mockProject.updated_at
        );
      }
    );

    it('does not allow a member to save workflow configuration', async () => {
      mockActorRole('member');

      await expect(
        service.updateProject(
          'user-member',
          'project-1',
          { workflow_config: boardConfig },
          mockProject.updated_at
        )
      ).rejects.toThrow(
        'Unauthorized. Only admins and managers can manage projects.'
      );
      expect(updateMock).not.toHaveBeenCalled();
    });

    it.each(['manager', 'admin'] as const)(
      'allows a %s to save a Figma link',
      async (role) => {
        mockActorRole(role);
        const figmaUrl = 'https://www.figma.com/design/file-1/Alice';
        updateMock.mockResolvedValue({ ...mockProject, figma_url: figmaUrl });

        await service.updateProject(
          'actor-id',
          'project-1',
          { figma_url: figmaUrl },
          mockProject.updated_at
        );

        expect(updateMock).toHaveBeenCalledWith(
          'project-1',
          { figma_url: figmaUrl },
          'actor-id',
          mockProject.updated_at
        );
      }
    );

    it('rejects a member changing a Figma link through the API service', async () => {
      mockActorRole('member');

      await expect(
        service.updateProject(
          'user-member',
          'project-1',
          { figma_url: 'https://www.figma.com/design/file-1/Alice' },
          mockProject.updated_at
        )
      ).rejects.toThrow(
        'Unauthorized. Only admins and managers can manage projects.'
      );
      expect(updateMock).not.toHaveBeenCalled();
    });

    it('updates project successfully as manager/admin', async () => {
      mockActorRole('manager');
      findByKeyMock.mockResolvedValue(null);
      updateMock.mockResolvedValue({ ...mockProject, name: 'Updated name' });

      const input = { name: 'Updated name', key: 'ALICE' };

      const result = await service.updateProject(
        'user-manager',
        'project-1',
        input,
        mockProject.updated_at
      );

      expect(findByKeyMock).toHaveBeenCalledWith('ALICE', 'project-1');
      expect(updateMock).toHaveBeenCalledWith(
        'project-1',
        input,
        'user-manager',
        mockProject.updated_at
      );
      expect(result.project.name).toBe('Updated name');
    });

    it('requires typeRemovalStrategies when removing types that still have work items', async () => {
      mockActorRole('manager');
      findByKeyMock.mockResolvedValue(null);
      findByIdMock.mockResolvedValue({
        ...mockProject,
        workflow_config: {
          work_item_types: buildDefaultProjectTypeDefs([
            'Epic',
            'Feature',
            'Story',
            'Task',
            'Issue',
          ]),
        },
      });
      previewWorkItemTypeRemovalMock.mockResolvedValue({
        groups: [
          {
            type: 'Feature',
            count: 2,
            childSlotParents: [],
            items: [],
          },
        ],
        totalAffected: 2,
      });

      await expect(
        service.updateProject(
          'user-manager',
          'project-1',
          {
            workflow_config: {
              work_item_types: buildDefaultProjectTypeDefs([
                'Epic',
                'Story',
                'Task',
                'Issue',
              ]),
            },
          },
          mockProject.updated_at
        )
      ).rejects.toThrow(/typeRemovalStrategies/);

      expect(applyWorkItemTypeRemovalStrategiesMock).not.toHaveBeenCalled();
      expect(updateMock).not.toHaveBeenCalled();
    });

    it('applies typeRemovalStrategies when removing types with existing work items', async () => {
      mockActorRole('manager');
      findByKeyMock.mockResolvedValue(null);
      findByIdMock.mockResolvedValue({
        ...mockProject,
        workflow_config: {
          work_item_types: buildDefaultProjectTypeDefs([
            'Epic',
            'Feature',
            'Story',
            'Task',
            'Issue',
          ]),
        },
      });
      updateMock.mockResolvedValue(mockProject);
      previewWorkItemTypeRemovalMock.mockResolvedValue({
        groups: [
          {
            type: 'Feature',
            count: 2,
            childSlotParents: [],
            items: [],
          },
        ],
        totalAffected: 2,
      });
      applyWorkItemTypeRemovalStrategiesMock.mockResolvedValue({
        detachedCount: 1,
        deletedCount: 0,
        migratedCount: 2,
      });

      const result = await service.updateProject(
        'user-manager',
        'project-1',
        {
          workflow_config: {
            work_item_types: buildDefaultProjectTypeDefs([
              'Epic',
              'Story',
              'Task',
              'Issue',
            ]),
          },
          typeRemovalStrategies: [
            { type: 'Feature', action: 'migrate', migrateTo: 'Story' },
          ],
        },
        mockProject.updated_at
      );

      expect(applyWorkItemTypeRemovalStrategiesMock).toHaveBeenCalledWith(
        'project-1',
        ['Epic', 'Story', 'Task', 'Issue'],
        [{ type: 'Feature', action: 'migrate', migrateTo: 'Story' }],
        null,
        buildDefaultProjectTypeDefs(['Epic', 'Story', 'Task', 'Issue'])
      );
      expect(result.typeRemoval).toEqual({
        detachedCount: 1,
        deletedCount: 0,
        migratedCount: 2,
      });
    });

    it('validates key uniqueness on update', async () => {
      mockActorRole('manager');
      findByKeyMock.mockResolvedValue({ id: 'project-2', key: 'ALICE' });

      const input = { key: 'ALICE' };

      await expect(
        service.updateProject(
          'user-manager',
          'project-1',
          input,
          mockProject.updated_at
        )
      ).rejects.toThrow('Another project with the key "ALICE" already exists.');

      expect(updateMock).not.toHaveBeenCalled();
    });

    it('adds the new owner as a member when ownership changes', async () => {
      mockActorRole('manager');
      findByKeyMock.mockResolvedValue(null);
      findByIdMock.mockResolvedValue(mockProject);
      updateMock.mockResolvedValue({
        ...mockProject,
        owner_id: 'user-new-owner',
      });
      ensureOwnerIsMemberMock.mockResolvedValue(undefined);

      await service.updateProject(
        'user-manager',
        'project-1',
        { owner_id: 'user-new-owner' },
        mockProject.updated_at
      );

      expect(ensureOwnerIsMemberMock).toHaveBeenCalledWith(
        'project-1',
        'user-new-owner',
        'user-manager'
      );
      expect(sendProjectMemberEmailMock).not.toHaveBeenCalled();
    });

    it('rejects updates for standard members', async () => {
      mockActorRole('member');

      await expect(
        service.updateProject(
          'user-member',
          'project-1',
          { name: 'Updated' },
          mockProject.updated_at
        )
      ).rejects.toThrow(
        'Unauthorized. Only admins and managers can manage projects.'
      );

      expect(updateMock).not.toHaveBeenCalled();
    });

    it('blocks non-owner managers from changing an admin-owned GitHub repo', async () => {
      mockActorRole('manager');
      findByKeyMock.mockResolvedValue(null);
      findByIdMock.mockResolvedValue({
        ...mockProject,
        github_repo: 'acme/old-repo',
        github_connection_id: 'conn-admin-1',
      });
      versionControlFindFirstMock.mockResolvedValue({
        user_id: 'user-admin',
        user: { role: 'admin' },
      });

      await expect(
        service.updateProject(
          'user-manager',
          'project-1',
          { github_repo: 'acme/new-repo' },
          mockProject.updated_at
        )
      ).rejects.toThrow(
        /GitHub connection was established by an administrator/
      );

      expect(versionControlFindFirstMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'conn-admin-1' },
        })
      );
      expect(updateMock).not.toHaveBeenCalled();
    });

    it('allows the admin who owns the GitHub connection to change the repo', async () => {
      mockActorRole('admin');
      findByKeyMock.mockResolvedValue(null);
      findByIdMock.mockResolvedValue({
        ...mockProject,
        github_repo: 'acme/old-repo',
        github_connection_id: 'conn-admin-1',
      });
      versionControlFindFirstMock.mockResolvedValue({
        user_id: 'user-admin',
        user: { role: 'admin' },
      });
      updateMock.mockResolvedValue({
        ...mockProject,
        github_repo: 'acme/new-repo',
        github_connection_id: 'conn-admin-1',
      });

      await service.updateProject(
        'user-admin',
        'project-1',
        { github_repo: 'acme/new-repo' },
        mockProject.updated_at
      );

      expect(updateMock).toHaveBeenCalled();
    });
  });

  describe('getProjectIntegrationsSummary', () => {
    it('aggregates SC, PM, and AI binding state for an accessible project', async () => {
      listAccessibleProjectIdsMock.mockResolvedValue(['project-1']);
      getDetailByIdMock.mockResolvedValue({
        ...mockProject,
        vc_connection_id: '11111111-1111-4111-8111-111111111111',
        vc_external: { vendor: 'github', repo: 'acme/alice' },
        pm_connection_id: '22222222-2222-4222-8222-222222222222',
        pm_external: { vendor: 'jira', project_key: 'ALICE' },
        figma_url: 'https://www.figma.com/design/file-1/Alice',
      });
      projectBindingsFindManyMock.mockResolvedValue([
        {
          integration_id: '33333333-3333-4333-8333-333333333333',
          is_default_for_project: true,
        },
        {
          integration_id: '44444444-4444-4444-8444-444444444444',
          is_default_for_project: false,
        },
      ]);
      projectManagementConnectionFindFirstMock.mockResolvedValue({
        provider_config: { site_url: 'https://acme.atlassian.net' },
      });

      const summary = await service.getProjectIntegrationsSummary(
        'project-1',
        'user-manager'
      );

      expect(summary).toEqual({
        project_id: 'project-1',
        source_control: {
          provider: 'github',
          connected: true,
          repo: 'acme/alice',
          connection_id: '11111111-1111-4111-8111-111111111111',
        },
        project_management: {
          provider: 'jira',
          connected: true,
          project_key: 'ALICE',
          connection_id: '22222222-2222-4222-8222-222222222222',
          site_url: 'https://acme.atlassian.net',
        },
        design: {
          figma: {
            connected: true,
            url: 'https://www.figma.com/design/file-1/Alice',
          },
        },
        ai_agents: {
          binding_count: 2,
          default_integration_id: '33333333-3333-4333-8333-333333333333',
        },
      });
      expect(projectManagementConnectionFindFirstMock).toHaveBeenCalledWith({
        where: {
          id: '22222222-2222-4222-8222-222222222222',
          vendor: 'jira',
        },
        select: { provider_config: true },
      });
    });

    it('returns null without querying connections when the project has no Jira association', async () => {
      getDetailByIdMock.mockResolvedValue({
        ...mockProject,
        vc_connection_id: '11111111-1111-4111-8111-111111111111',
        vc_external: { vendor: 'github', repo: 'acme/alice' },
        figma_url: 'https://www.figma.com/design/file-1/Alice',
      });

      const summary = await service.getProjectIntegrationsSummary(
        'project-1',
        'user-manager'
      );

      expect(summary.project_management.site_url).toBeNull();
      expect(projectManagementConnectionFindFirstMock).not.toHaveBeenCalled();
      expect(summary.source_control.repo).toBe('acme/alice');
      expect(summary.design.figma.url).toBe(
        'https://www.figma.com/design/file-1/Alice'
      );
    });

    it('returns null when the linked Jira connection no longer exists', async () => {
      getDetailByIdMock.mockResolvedValue({
        ...mockProject,
        pm_connection_id: '22222222-2222-4222-8222-222222222222',
        pm_external: { vendor: 'jira', project_key: 'ALICE' },
      });

      const summary = await service.getProjectIntegrationsSummary(
        'project-1',
        'user-manager'
      );

      expect(summary.project_management.site_url).toBeNull();
    });

    it.each([
      { label: 'malformed configuration', providerConfig: 'not-json' },
      { label: 'missing site URL', providerConfig: {} },
    ])('returns null for $label', async ({ providerConfig }) => {
      getDetailByIdMock.mockResolvedValue({
        ...mockProject,
        pm_connection_id: '22222222-2222-4222-8222-222222222222',
        pm_external: { vendor: 'jira', project_key: 'ALICE' },
      });
      projectManagementConnectionFindFirstMock.mockResolvedValue({
        provider_config: providerConfig,
      });

      const summary = await service.getProjectIntegrationsSummary(
        'project-1',
        'user-manager'
      );

      expect(summary.project_management.site_url).toBeNull();
    });

    it.each([
      // eslint-disable-next-line sonarjs/no-clear-text-protocols -- verifies HTTPS is required
      'http://acme.atlassian.net',
      'javascript:alert(1)',
      'data:text/html,unsafe',
      '/relative',
      'not a URL',
      'https://user:password@acme.atlassian.net',
      'https://acme.atlassian.net:8443',
      'https://acme.atlassian.net/jira',
      'https://acme.atlassian.net?redirect=unsafe',
      'https://acme.atlassian.net#fragment',
      'https://acme.example.com',
      'https://acme.atlassian.net.example.com',
    ])('suppresses unsafe Jira site URL %s', async (siteUrl) => {
      getDetailByIdMock.mockResolvedValue({
        ...mockProject,
        pm_connection_id: '22222222-2222-4222-8222-222222222222',
        pm_external: { vendor: 'jira', project_key: 'ALICE' },
      });
      projectManagementConnectionFindFirstMock.mockResolvedValue({
        provider_config: { site_url: siteUrl },
      });

      const summary = await service.getProjectIntegrationsSummary(
        'project-1',
        'user-manager'
      );

      expect(summary.project_management.site_url).toBeNull();
    });

    it('queries only the project-linked Jira connection without an unrelated fallback', async () => {
      const linkedConnectionId = '22222222-2222-4222-8222-222222222222';
      getDetailByIdMock.mockResolvedValue({
        ...mockProject,
        pm_connection_id: linkedConnectionId,
        pm_external: { vendor: 'jira', project_key: 'ALICE' },
      });
      projectManagementConnectionFindFirstMock.mockResolvedValue(null);

      const summary = await service.getProjectIntegrationsSummary(
        'project-1',
        'user-manager'
      );

      expect(projectManagementConnectionFindFirstMock).toHaveBeenCalledTimes(1);
      expect(projectManagementConnectionFindFirstMock).toHaveBeenCalledWith({
        where: { id: linkedConnectionId, vendor: 'jira' },
        select: { provider_config: true },
      });
      expect(summary.project_management.site_url).toBeNull();
    });

    it('rejects actors without project access', async () => {
      listAccessibleProjectIdsMock.mockResolvedValue([]);

      await expect(
        service.getProjectIntegrationsSummary('project-1', 'user-outsider')
      ).rejects.toThrow('Unauthorized project workspace access.');

      expect(projectBindingsFindManyMock).not.toHaveBeenCalled();
      expect(projectManagementConnectionFindFirstMock).not.toHaveBeenCalled();
    });
  });

  describe('softDeleteProject', () => {
    it('sets deleted_at and archives project', async () => {
      mockActorRole('manager');
      updateMock.mockResolvedValue({
        ...mockProject,
        status: 'archived',
        deleted_at: '2026-08-11T00:00:00.000Z',
      });

      const result = await service.softDeleteProject(
        'user-manager',
        'project-1',
        mockProject.updated_at
      );

      expect(updateMock).toHaveBeenCalledWith(
        'project-1',
        expect.objectContaining({
          status: 'archived',
          deleted_at: expect.any(String),
        }),
        'user-manager',
        mockProject.updated_at
      );
      expect(result.status).toBe('archived');
      expect(result.deleted_at).not.toBeNull();
    });

    it('rejects soft delete for standard members', async () => {
      mockActorRole('member');

      await expect(
        service.softDeleteProject(
          'user-member',
          'project-1',
          mockProject.updated_at
        )
      ).rejects.toThrow(
        'Unauthorized. Only admins and managers can manage projects.'
      );

      expect(updateMock).not.toHaveBeenCalled();
    });
  });

  describe('enqueueSoftDeleteProject', () => {
    it('accepts archive and notifies when background archive succeeds', async () => {
      mockActorRole('manager');
      findByIdMock.mockResolvedValue(mockProject);
      updateMock.mockResolvedValue({
        ...mockProject,
        status: 'archived',
        deleted_at: '2026-08-11T00:00:00.000Z',
      });
      notificationsCreateMock.mockResolvedValue({});

      const accepted = await service.enqueueSoftDeleteProject(
        'user-manager',
        'project-1',
        mockProject.updated_at
      );

      expect(accepted.correlationId).toBeTruthy();
      expect(accepted.message).toMatch(/archive started/i);

      await vi.waitFor(() => {
        expect(updateMock).toHaveBeenCalled();
        expect(notificationsCreateMock).toHaveBeenCalledWith({
          data: expect.objectContaining({
            user_id: 'user-manager',
            type: 'entity_archived',
            related_item_id: 'project-1',
          }),
        });
      });
    });
  });

  describe('restoreProject', () => {
    it('clears deleted_at and sets project to active', async () => {
      mockActorRole('manager');
      updateMock.mockResolvedValue({
        ...mockProject,
        status: 'active',
        deleted_at: null,
      });

      const result = await service.restoreProject(
        'user-manager',
        'project-1',
        mockProject.updated_at
      );

      expect(updateMock).toHaveBeenCalledWith(
        'project-1',
        {
          deleted_at: null,
          status: 'active',
        },
        'user-manager',
        mockProject.updated_at
      );
      expect(result.status).toBe('active');
      expect(result.deleted_at).toBeNull();
    });

    it('rejects restore for standard members', async () => {
      mockActorRole('member');

      await expect(
        service.restoreProject(
          'user-member',
          'project-1',
          mockProject.updated_at
        )
      ).rejects.toThrow(
        'Unauthorized. Only admins and managers can manage projects.'
      );

      expect(updateMock).not.toHaveBeenCalled();
    });
  });

  describe('addMember', () => {
    const targetUser = {
      id: 'user-member',
      name: 'Taylor Member',
      email: 'taylor@example.com',
      role: 'member' as const,
      active: true,
      membership_status: 'active' as const,
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    };

    beforeEach(() => {
      listMembersMock.mockResolvedValue([]);
      findByIdMock.mockResolvedValue(mockProject);
      findUserByIdMock.mockResolvedValue(targetUser);
      addMemberMock.mockResolvedValue(true);
      sendProjectMemberEmailMock.mockResolvedValue(undefined);
    });

    it.each(['manager', 'admin'] as const)(
      'notifies the existing user after an authorized %s persists membership',
      async (role) => {
        mockActorRole(role);

        await service.addMember('actor-1', 'project-1', 'user-member');

        expect(addMemberMock).toHaveBeenCalledWith(
          'project-1',
          'user-member',
          'actor-1'
        );
        expect(sendProjectMemberEmailMock).toHaveBeenCalledWith(
          expect.objectContaining({
            to: 'taylor@example.com',
            subject: 'Added to Alice Project on Alice',
          })
        );
        expect(sendProjectMemberEmailMock.mock.calls[0]?.[0].text).toContain(
          'http://localhost:3000/projects/ALICE'
        );
        expect(addMemberMock.mock.invocationCallOrder[0]).toBeLessThan(
          sendProjectMemberEmailMock.mock.invocationCallOrder[0]!
        );
      }
    );

    it('does not write or notify when the user is already a member', async () => {
      mockActorRole('manager');
      listMembersMock.mockResolvedValue([{ user_id: 'user-member' }]);

      await expect(
        service.addMember('actor-1', 'project-1', 'user-member')
      ).rejects.toThrow('User is already a member of this project.');

      expect(addMemberMock).not.toHaveBeenCalled();
      expect(sendProjectMemberEmailMock).not.toHaveBeenCalled();
    });

    it('uses a new idempotency key for a legitimate future re-addition', async () => {
      mockActorRole('manager');

      await service.addMember('actor-1', 'project-1', 'user-member');
      await service.addMember('actor-1', 'project-1', 'user-member');

      const firstKey =
        sendProjectMemberEmailMock.mock.calls[0]?.[0].idempotencyKey;
      const secondKey =
        sendProjectMemberEmailMock.mock.calls[1]?.[0].idempotencyKey;
      expect(firstKey).toMatch(/^project-member-added:/);
      expect(secondKey).toMatch(/^project-member-added:/);
      expect(secondKey).not.toBe(firstKey);
    });

    it('does not notify when a concurrent request inserts first', async () => {
      mockActorRole('manager');
      addMemberMock.mockResolvedValue(false);

      await expect(
        service.addMember('actor-1', 'project-1', 'user-member')
      ).rejects.toThrow('User is already a member of this project.');

      expect(sendProjectMemberEmailMock).not.toHaveBeenCalled();
    });

    it('does not inspect membership or notify after failed authorization', async () => {
      mockActorRole('member');

      await expect(
        service.addMember('actor-1', 'project-1', 'user-member')
      ).rejects.toThrow(
        'Unauthorized. Only admins and managers can manage projects.'
      );

      expect(listMembersMock).not.toHaveBeenCalled();
      expect(addMemberMock).not.toHaveBeenCalled();
      expect(sendProjectMemberEmailMock).not.toHaveBeenCalled();
    });

    it('does not notify when membership persistence fails', async () => {
      mockActorRole('manager');
      addMemberMock.mockRejectedValue(new Error('database unavailable'));

      await expect(
        service.addMember('actor-1', 'project-1', 'user-member')
      ).rejects.toThrow('database unavailable');

      expect(sendProjectMemberEmailMock).not.toHaveBeenCalled();
    });

    it('keeps a successful membership when email delivery fails', async () => {
      mockActorRole('manager');
      const consoleError = vi
        .spyOn(console, 'error')
        .mockImplementation(() => {});
      sendProjectMemberEmailMock.mockRejectedValue(
        new Error('provider included recipient@example.com in its error')
      );

      await expect(
        service.addMember('actor-1', 'project-1', 'user-member')
      ).resolves.toBeUndefined();

      expect(addMemberMock).toHaveBeenCalledOnce();
      expect(consoleError).toHaveBeenCalledWith(
        'error. project member email notification failed'
      );
      expect(consoleError).not.toHaveBeenCalledWith(
        expect.stringContaining('recipient@example.com')
      );
      consoleError.mockRestore();
    });

    it('keeps a successful membership when safe template construction fails', async () => {
      mockActorRole('manager');
      const consoleError = vi
        .spyOn(console, 'error')
        .mockImplementation(() => {});
      findUserByIdMock.mockResolvedValue({
        ...targetUser,
        email: 'member@example.com\r\nBcc: attacker@example.com',
      });

      await expect(
        service.addMember('actor-1', 'project-1', 'user-member')
      ).resolves.toBeUndefined();

      expect(addMemberMock).toHaveBeenCalledOnce();
      expect(sendProjectMemberEmailMock).not.toHaveBeenCalled();
      expect(consoleError).toHaveBeenCalledWith(
        'error. project member email notification failed'
      );
      consoleError.mockRestore();
    });

    it('requires trusted project and user records before persistence', async () => {
      mockActorRole('manager');
      findUserByIdMock.mockResolvedValue(null);

      await expect(
        service.addMember('actor-1', 'project-1', 'missing-user')
      ).rejects.toThrow('User not found.');

      expect(addMemberMock).not.toHaveBeenCalled();
      expect(sendProjectMemberEmailMock).not.toHaveBeenCalled();
    });
  });

  describe('removeMember', () => {
    it('removes a non-owner member', async () => {
      mockActorRole('manager');
      findByIdMock.mockResolvedValue(mockProject);
      removeMemberMock.mockResolvedValue(undefined);

      await service.removeMember('user-manager', 'project-1', 'user-member');

      expect(removeMemberMock).toHaveBeenCalledWith('project-1', 'user-member');
    });

    it('rejects removing the project owner', async () => {
      mockActorRole('manager');
      findByIdMock.mockResolvedValue(mockProject);

      await expect(
        service.removeMember('user-manager', 'project-1', 'user-manager')
      ).rejects.toThrow(
        'Cannot remove the project owner from members. Change the project owner first.'
      );

      expect(removeMemberMock).not.toHaveBeenCalled();
    });

    it('rejects removing the project creator', async () => {
      mockActorRole('manager');
      findByIdMock.mockResolvedValue(mockProject);

      await expect(
        service.removeMember('user-manager', 'project-1', 'user-admin')
      ).rejects.toThrow(
        'Cannot remove the project creator from members. The admin who created this project stays assigned.'
      );

      expect(removeMemberMock).not.toHaveBeenCalled();
    });
  });

  describe('hardDeleteProject', () => {
    it('deletes project permanently when administrator', async () => {
      mockActorRole('admin');
      deleteMock.mockResolvedValue(undefined);

      await service.hardDeleteProject('user-admin', 'project-1');

      expect(deleteMock).toHaveBeenCalledWith('project-1');
    });

    it('rejects hard delete when actor is only a manager', async () => {
      mockActorRole('manager');

      await expect(
        service.hardDeleteProject('user-manager', 'project-1')
      ).rejects.toThrow(
        'Unauthorized. Only administrators can create or permanently delete projects.'
      );

      expect(deleteMock).not.toHaveBeenCalled();
    });
  });

  describe('enqueueHardDeleteProject', () => {
    it('accepts purge and notifies when background purge succeeds', async () => {
      mockActorRole('admin');
      findByIdMock.mockResolvedValue(mockProject);
      deleteMock.mockResolvedValue(undefined);
      notificationsCreateMock.mockResolvedValue({});

      const accepted = await service.enqueueHardDeleteProject(
        'user-admin',
        'project-1'
      );

      expect(accepted.correlationId).toBeTruthy();
      expect(accepted.message).toMatch(/permanent delete started/i);

      await vi.waitFor(() => {
        expect(deleteMock).toHaveBeenCalledWith('project-1');
        expect(notificationsCreateMock).toHaveBeenCalledWith({
          data: expect.objectContaining({
            user_id: 'user-admin',
            type: 'entity_purged',
            related_item_id: null,
          }),
        });
      });
    });
  });

  describe('listProjectsForActor', () => {
    const accessibleProjects = [
      {
        id: 'proj-1',
        name: 'Alpha Project',
        key: 'ALPHA',
        description: 'First project',
        status: 'active' as const,
      },
      {
        id: 'proj-2',
        name: 'Beta Project',
        key: 'BETA',
        description: 'Second project',
        status: 'active' as const,
      },
    ];

    it('returns accessible projects and permissions for member role', async () => {
      mockActorRole('member');
      listAccessibleProjectIdsMock.mockResolvedValue(['proj-1']);
      listAccessibleSummariesMock.mockResolvedValue([accessibleProjects[0]]);

      const result = await service.listProjectsForActor('user-member');

      expect(listAccessibleProjectIdsMock).toHaveBeenCalledWith('user-member');
      expect(listAccessibleSummariesMock).toHaveBeenCalledWith({
        accessibleIds: ['proj-1'],
        status: 'active',
        search: undefined,
      });
      expect(result).toEqual({
        projects: [accessibleProjects[0]],
        totalCount: 1,
        userRole: 'member',
        permissions: {
          role: 'member',
          canCreate: false,
          canManage: false,
          canPurge: false,
        },
      });
    });

    it('returns manager permissions and accessible projects for manager role', async () => {
      mockActorRole('manager');
      listAccessibleProjectIdsMock.mockResolvedValue(['proj-1', 'proj-2']);
      listAccessibleSummariesMock.mockResolvedValue(accessibleProjects);

      const result = await service.listProjectsForActor('user-manager');

      expect(result).toEqual({
        projects: accessibleProjects,
        totalCount: 2,
        userRole: 'manager',
        permissions: {
          role: 'manager',
          canCreate: false,
          canManage: true,
          canPurge: false,
        },
      });
    });

    it('returns admin permissions and accessible projects for admin role', async () => {
      mockActorRole('admin');
      listAccessibleProjectIdsMock.mockResolvedValue(['proj-1', 'proj-2']);
      listAccessibleSummariesMock.mockResolvedValue(accessibleProjects);

      const result = await service.listProjectsForActor('user-admin');

      expect(result).toEqual({
        projects: accessibleProjects,
        totalCount: 2,
        userRole: 'admin',
        permissions: {
          role: 'admin',
          canCreate: true,
          canManage: true,
          canPurge: true,
        },
      });
    });

    it('returns empty list without calling listAccessibleSummaries when user has no accessible projects', async () => {
      mockActorRole('member');
      listAccessibleProjectIdsMock.mockResolvedValue([]);

      const result = await service.listProjectsForActor('user-member');

      expect(listAccessibleSummariesMock).not.toHaveBeenCalled();
      expect(result).toEqual({
        projects: [],
        totalCount: 0,
        userRole: 'member',
        permissions: {
          role: 'member',
          canCreate: false,
          canManage: false,
          canPurge: false,
        },
      });
    });
  });
});
