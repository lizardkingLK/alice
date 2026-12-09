import { beforeEach, describe, expect, it, vi } from 'vitest';

const getDbUserMock = vi.hoisted(() => vi.fn());
const listAccessibleProjectIdsMock = vi.hoisted(() => vi.fn());
const getAccessibleProjectListMock = vi.hoisted(() => vi.fn());
const getUserListMock = vi.hoisted(() => vi.fn());
const getProjectMembersByProjectIdsMock = vi.hoisted(() => vi.fn());
const getWorkItemsMock = vi.hoisted(() => vi.fn());
const getSprintsPaginatedServerMock = vi.hoisted(() => vi.fn());
const createClientMock = vi.hoisted(() => vi.fn());
const workflowConfigQueryMocks = vi.hoisted(() => {
  const single = vi.fn();
  const eq = vi.fn(() => ({ single }));
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));
  return { from, single };
});

vi.mock('@/lib/auth', () => ({
  getDbUser: getDbUserMock,
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: createClientMock,
}));

vi.mock('@/lib/projects/project-workspace-access', () => ({
  listAccessibleProjectIds: listAccessibleProjectIdsMock,
}));

vi.mock('@/lib/projects/accessible-project-list', () => ({
  getAccessibleProjectList: getAccessibleProjectListMock,
}));

vi.mock('@/app/users/_services/users.reads.server', () => ({
  getUserList: getUserListMock,
}));

vi.mock('@/app/projects/_services/projects.reads.server', () => ({
  getProjectMembersByProjectIds: getProjectMembersByProjectIdsMock,
}));

vi.mock('@/app/work-items/_services/work-items.reads.server', () => ({
  getWorkItems: getWorkItemsMock,
}));

vi.mock('@/app/sprints/_services/sprints.reads.server', () => ({
  getSprintsPaginatedServer: getSprintsPaginatedServerMock,
}));

vi.mock('@/app/board/_services/board.reads.defaults.server', () => ({
  EMPTY_ACTIVE_SPRINTS_PAGE: { sprints: [] },
}));

vi.mock('@/app/board/_components/board-workspace', () => ({
  BoardWorkspace: (props: unknown) => props,
}));

import { BoardData } from '@/app/board/_components/board-data';

const MOCK_ACCESSIBLE_PROJECTS = [
  { id: 'proj-1', name: 'Project 1', status: 'active' },
  { id: 'proj-2', name: 'Project 2', status: 'active' },
];

const MOCK_WORK_ITEMS = [
  {
    id: 'wi-1',
    title: 'Work Item 1',
    project_id: 'proj-1',
    status: 'In Progress',
  },
  { id: 'wi-2', title: 'Work Item 2', project_id: 'proj-2', status: 'Todo' },
];

const MOCK_SPRINTS = [
  { id: 'sprint-1', name: 'Sprint 1', project: { id: 'proj-1' } },
  { id: 'sprint-2', name: 'Sprint 2', project: { id: 'proj-2' } },
];

describe('BoardData project scoping', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getAccessibleProjectListMock.mockResolvedValue(MOCK_ACCESSIBLE_PROJECTS);
    getUserListMock.mockResolvedValue([]);
    getProjectMembersByProjectIdsMock.mockResolvedValue({});
    getWorkItemsMock.mockResolvedValue(MOCK_WORK_ITEMS);
    getSprintsPaginatedServerMock.mockResolvedValue({ sprints: MOCK_SPRINTS });
    createClientMock.mockResolvedValue({
      from: workflowConfigQueryMocks.from,
    });
    workflowConfigQueryMocks.single.mockResolvedValue({
      data: { workflow_config: null },
      error: null,
    });
  });

  it('scopes admin the same as any role (membership-only project list)', async () => {
    getDbUserMock.mockResolvedValue({ id: 'admin-1', role: 'admin' });
    listAccessibleProjectIdsMock.mockResolvedValue(['proj-1', 'proj-2']);
    getProjectMembersByProjectIdsMock.mockResolvedValue({
      'proj-1': [],
      'proj-2': [],
    });

    const jsx = await BoardData({ searchParams: Promise.resolve({}) });
    const props = jsx.props as {
      projects: typeof MOCK_ACCESSIBLE_PROJECTS;
      sprints: typeof MOCK_SPRINTS;
      projectMembersByProjectId: Record<string, unknown[]>;
      allowAllFilters: boolean;
      usesCustomBoardConfig: boolean;
    };

    expect(listAccessibleProjectIdsMock).toHaveBeenCalledWith('admin-1');
    expect(getAccessibleProjectListMock).toHaveBeenCalledWith('admin-1');
    expect(getWorkItemsMock).toHaveBeenCalledWith({
      projectId: undefined,
      sprintId: undefined,
      projectIds: ['proj-1', 'proj-2'],
    });
    expect(getProjectMembersByProjectIdsMock).toHaveBeenCalledWith([
      'proj-1',
      'proj-2',
    ]);
    expect(props.projects).toEqual(MOCK_ACCESSIBLE_PROJECTS);
    expect(props.sprints).toEqual(MOCK_SPRINTS);
    expect(props.projectMembersByProjectId).toEqual({
      'proj-1': [],
      'proj-2': [],
    });
    expect(props.allowAllFilters).toBe(true);
    expect(props.usesCustomBoardConfig).toBe(false);
  });

  it('scopes projects, sprints, and work items to accessible projects for member user', async () => {
    getDbUserMock.mockResolvedValue({ id: 'member-1', role: 'member' });
    listAccessibleProjectIdsMock.mockResolvedValue(['proj-1']);
    getAccessibleProjectListMock.mockResolvedValue([
      { id: 'proj-1', name: 'Project 1', status: 'active' },
    ]);

    const jsx = await BoardData({ searchParams: Promise.resolve({}) });
    const props = jsx.props as {
      projects: typeof MOCK_ACCESSIBLE_PROJECTS;
      sprints: typeof MOCK_SPRINTS;
      allowAllFilters: boolean;
    };

    expect(listAccessibleProjectIdsMock).toHaveBeenCalledWith('member-1');
    expect(getWorkItemsMock).toHaveBeenCalledWith({
      projectId: undefined,
      sprintId: undefined,
      projectIds: ['proj-1'],
    });
    expect(props.projects).toEqual([
      { id: 'proj-1', name: 'Project 1', status: 'active' },
    ]);
    expect(props.sprints).toEqual([
      { id: 'sprint-1', name: 'Sprint 1', project: { id: 'proj-1' } },
    ]);
    expect(props.allowAllFilters).toBe(true);
  });

  it('returns empty lists when user has no accessible projects', async () => {
    getDbUserMock.mockResolvedValue({ id: 'member-2', role: 'member' });
    listAccessibleProjectIdsMock.mockResolvedValue([]);
    getAccessibleProjectListMock.mockResolvedValue([]);

    const jsx = await BoardData({ searchParams: Promise.resolve({}) });
    const props = jsx.props as {
      projects: typeof MOCK_ACCESSIBLE_PROJECTS;
      sprints: typeof MOCK_SPRINTS;
      projectMembersByProjectId: Record<string, unknown[]>;
    };

    expect(getWorkItemsMock).not.toHaveBeenCalled();
    expect(getProjectMembersByProjectIdsMock).not.toHaveBeenCalled();
    expect(props.projects).toEqual([]);
    expect(props.sprints).toEqual([]);
    expect(props.projectMembersByProjectId).toEqual({});
  });

  it('loads workflow config only for an accessible selected project', async () => {
    getDbUserMock.mockResolvedValue({ id: 'member-1', role: 'member' });
    listAccessibleProjectIdsMock.mockResolvedValue(['proj-1']);
    const columns = [
      { id: 'new', name: 'New', status: 'New' },
      { id: 'ready', name: 'Ready', status: 'ToDo' },
      { id: 'development', name: 'Development', status: 'InProgress' },
      { id: 'testing', name: 'Testing', status: 'Testing' },
      { id: 'done', name: 'Done', status: 'Done' },
    ];
    workflowConfigQueryMocks.single.mockResolvedValue({
      data: { workflow_config: { version: '1', columns } },
      error: null,
    });

    const jsx = await BoardData({
      searchParams: Promise.resolve({ project: 'proj-1' }),
    });

    expect(workflowConfigQueryMocks.from).toHaveBeenCalledWith('projects');
    expect(jsx.props.boardColumns).toEqual(columns);
    expect(jsx.props.usesCustomBoardConfig).toBe(true);
    expect(jsx.props.boardMode).toBe('legacy');
  });

  it('loads workflow envelope columns and tabs for an accessible project', async () => {
    const { createSeededDefaultWorkflowConfig } =
      await import('@repo/types/api/v1');
    getDbUserMock.mockResolvedValue({ id: 'member-1', role: 'member' });
    listAccessibleProjectIdsMock.mockResolvedValue(['proj-1']);
    const envelope = createSeededDefaultWorkflowConfig();
    workflowConfigQueryMocks.single.mockResolvedValue({
      data: { workflow_config: envelope },
      error: null,
    });

    const jsx = await BoardData({
      searchParams: Promise.resolve({ project: 'proj-1' }),
    });

    expect(jsx.props.boardMode).toBe('workflow');
    expect(jsx.props.activeWorkflowId).toBe(envelope.defaultWorkflowId);
    expect(jsx.props.workflowTabs).toHaveLength(1);
    expect(jsx.props.usesCustomBoardConfig).toBe(true);
    expect(
      jsx.props.boardColumns.map((column: { id: string }) => column.id)
    ).toEqual(['New', 'ToDo', 'InProgress', 'Testing', 'Done']);
  });

  it('does not load workflow config for an inaccessible selected project', async () => {
    getDbUserMock.mockResolvedValue({ id: 'member-1', role: 'member' });
    listAccessibleProjectIdsMock.mockResolvedValue(['proj-1']);

    await BoardData({
      searchParams: Promise.resolve({ project: 'proj-outside' }),
    });

    expect(createClientMock).not.toHaveBeenCalled();
  });

  it('falls back to default columns when the config query fails', async () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});
    getDbUserMock.mockResolvedValue({ id: 'member-1', role: 'member' });
    listAccessibleProjectIdsMock.mockResolvedValue(['proj-1']);
    workflowConfigQueryMocks.single.mockResolvedValue({
      data: null,
      error: { message: 'temporary database error' },
    });

    const jsx = await BoardData({
      searchParams: Promise.resolve({ project: 'proj-1' }),
    });

    expect(
      jsx.props.boardColumns.map((column: { id: string }) => column.id)
    ).toEqual(['New', 'ToDo', 'InProgress', 'Testing', 'Done']);
    expect(jsx.props.usesCustomBoardConfig).toBe(false);
    consoleError.mockRestore();
  });
});
