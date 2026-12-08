import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.GITHUB_ACTIONS = 'true';
});

// Mock supabase module to avoid real instantiation and websocket issues
vi.mock('../../src/lib/supabase', () => ({
  supabase: {
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          not: vi.fn().mockResolvedValue({ data: [], error: null }),
        })),
      })),
    })),
  },
}));

import express from 'express';
import type { Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { createProjectsRouter } from '../../src/routes/api/projects/projects.route';
import {
  ProjectTeamValidationError,
  type ProjectsService,
} from '../../src/routes/api/projects/projects.service';

const {
  listProjectsPaginatedMock,
  getProjectDetailMock,
  listProjectMembersPrismaMock,
  enqueueCreateProjectMock,
  enqueueSoftDeleteProjectMock,
  enqueueHardDeleteProjectMock,
  addMemberMock,
  getProjectIntegrationsSummaryMock,
  updateProjectMock,
  requireApiAuthMock,
} = vi.hoisted(() => ({
  listProjectsPaginatedMock: vi.fn(),
  getProjectDetailMock: vi.fn(),
  listProjectMembersPrismaMock: vi.fn(),
  enqueueCreateProjectMock: vi.fn(),
  enqueueSoftDeleteProjectMock: vi.fn(),
  enqueueHardDeleteProjectMock: vi.fn(),
  addMemberMock: vi.fn(),
  getProjectIntegrationsSummaryMock: vi.fn(),
  updateProjectMock: vi.fn(),
  requireApiAuthMock: vi.fn(),
}));

vi.mock('../../src/middlewares/auth', () => ({
  requireApiAuth: requireApiAuthMock,
}));

const projectsService = {
  listProjectsPaginated: listProjectsPaginatedMock,
  getProjectDetail: getProjectDetailMock,
  listProjectMembersPrisma: listProjectMembersPrismaMock,
  listPendingMemberInvitations: vi.fn().mockResolvedValue([]),
  enqueueCreateProject: enqueueCreateProjectMock,
  enqueueSoftDeleteProject: enqueueSoftDeleteProjectMock,
  enqueueHardDeleteProject: enqueueHardDeleteProjectMock,
  addMember: addMemberMock,
  getProjectIntegrationsSummary: getProjectIntegrationsSummaryMock,
  updateProject: updateProjectMock,
} as unknown as ProjectsService;

const workItemService = {
  createWorkItem: vi.fn(),
};

const jiraService = {
  fetchIssuesForProjectLink: vi.fn(),
};

async function withApp(run: (baseUrl: string) => Promise<void>): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json());
  const router = createProjectsRouter({
    projectsService,
    workItemService,
    jiraService,
  });
  app.use('/api/projects', router);
  app.use('/api/v1/projects', router);

  const server: Server = await new Promise((resolve) => {
    const next = app.listen(0, '127.0.0.1', () => resolve(next));
  });

  try {
    const address = server.address() as AddressInfo;
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

const mockProjectDetail = {
  id: '33333333-3333-4333-8333-333333333333',
  name: 'Alice Project',
  key: 'ALICE',
  description: 'A description',
  status: 'active',
  owner_id: '11111111-1111-4111-8111-111111111111',
  start_date: '2026-08-25',
  end_date: '2026-08-30',
  created_at: '2026-08-25T12:00:00.000Z',
  updated_at: '2026-08-25T12:00:00.000Z',
  deleted_at: null,
  logo_url: null,
  cover_picture: null,
  github_token: 'secret-token',
  owner: {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Owner',
    email: 'owner@example.com',
  },
};

const validCreateBody = {
  name: 'Alice Project',
  key: 'ALICE',
  description: 'A description',
  owner_id: '11111111-1111-4111-8111-111111111111',
  start_date: '2099-09-01',
  end_date: '2099-09-30',
  status: 'active',
};

describe('projects unused Prisma GET routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireApiAuthMock.mockImplementation(
      (req: { userId?: string }, _res: unknown, next: () => void) => {
        req.userId = '11111111-1111-4111-8111-111111111111';
        next();
      }
    );
  });

  it('rejects an unauthenticated project update before calling the service', async () => {
    requireApiAuthMock.mockImplementationOnce(
      (
        _req: unknown,
        res: { status: (code: number) => { json: (body: unknown) => void } }
      ) => {
        res.status(401).json({ error: 'Unauthorized' });
      }
    );

    await withApp(async (baseUrl) => {
      const response = await fetch(
        `${baseUrl}/api/projects/${mockProjectDetail.id}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: 'Unauthorized update',
            expectedUpdatedAt: mockProjectDetail.updated_at,
          }),
        }
      );

      expect(response.status).toBe(401);
      await expect(response.json()).resolves.toEqual({ error: 'Unauthorized' });
    });

    expect(updateProjectMock).not.toHaveBeenCalled();
  });

  it('returns forbidden when an authenticated user cannot update the project', async () => {
    updateProjectMock.mockRejectedValueOnce(
      new Error(
        'Unauthorized. You do not have permission to manage this project.'
      )
    );

    await withApp(async (baseUrl) => {
      const response = await fetch(
        `${baseUrl}/api/projects/${mockProjectDetail.id}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: 'Unauthorized update',
            expectedUpdatedAt: mockProjectDetail.updated_at,
          }),
        }
      );

      expect(response.status).toBe(403);
      await expect(response.json()).resolves.toEqual({
        error:
          'Unauthorized. You do not have permission to manage this project.',
      });
    });

    expect(updateProjectMock).toHaveBeenCalledWith(
      '11111111-1111-4111-8111-111111111111',
      mockProjectDetail.id,
      { name: 'Unauthorized update', status: 'active' },
      mockProjectDetail.updated_at
    );
  });

  it('returns the paginated Prisma list envelope', async () => {
    const page = {
      projects: [{ ...mockProjectDetail, team_count: 2 }],
      totalCount: 1,
      page: 1,
      limit: 10,
      totalPages: 1,
    };
    listProjectsPaginatedMock.mockResolvedValue(page);

    await withApp(async (baseUrl) => {
      const response = await fetch(
        `${baseUrl}/api/projects?status=active&search=Alice`
      );
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body.totalCount).toBe(1);
      expect(body.projects[0].id).toBe(mockProjectDetail.id);
      expect(listProjectsPaginatedMock).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'active',
          search: 'Alice',
          page: 1,
          limit: 10,
        }),
        '11111111-1111-4111-8111-111111111111'
      );
    });
  });

  it('rejects invalid list pagination', async () => {
    await withApp(async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/projects?page=0`);
      expect(response.status).toBe(400);
      expect(listProjectsPaginatedMock).not.toHaveBeenCalled();
    });
  });

  it('returns Prisma detail by id without secret token', async () => {
    getProjectDetailMock.mockResolvedValue(mockProjectDetail);

    await withApp(async (baseUrl) => {
      const response = await fetch(
        `${baseUrl}/api/projects/${mockProjectDetail.id}`
      );
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body.data.github_token).toBeUndefined();
      expect(body.data.has_github_token).toBe(true);
      expect(getProjectDetailMock).toHaveBeenCalledWith(
        mockProjectDetail.id,
        '11111111-1111-4111-8111-111111111111'
      );
    });
  });

  it('returns 404 when project is missing', async () => {
    getProjectDetailMock.mockResolvedValue(null);
    const id = '22222222-2222-4222-8222-222222222222';

    await withApp(async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/projects/${id}`);
      const body = await response.json();

      expect(response.status).toBe(404);
      expect(body).toEqual({ data: null, error: 'Project not found' });
    });
  });

  it('returns project integrations summary facade', async () => {
    const summary = {
      project_id: mockProjectDetail.id,
      source_control: {
        provider: 'github' as const,
        connected: true,
        repo: 'acme/alice',
        connection_id: '11111111-1111-4111-8111-111111111111',
      },
      project_management: {
        provider: null,
        connected: false,
        project_key: null,
        connection_id: null,
        site_url: null,
      },
      design: {
        figma: {
          connected: false,
          url: null,
        },
      },
      ai_agents: {
        binding_count: 0,
        default_integration_id: null,
      },
    };
    getProjectIntegrationsSummaryMock.mockResolvedValue(summary);

    await withApp(async (baseUrl) => {
      const response = await fetch(
        `${baseUrl}/api/projects/${mockProjectDetail.id}/integrations-summary`
      );
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body).toEqual({ summary });
      expect(getProjectIntegrationsSummaryMock).toHaveBeenCalledWith(
        mockProjectDetail.id,
        '11111111-1111-4111-8111-111111111111'
      );
    });
  });

  it('rejects an unauthenticated integrations summary request before calling the service', async () => {
    requireApiAuthMock.mockImplementationOnce(
      (
        _req: unknown,
        res: { status: (code: number) => { json: (body: unknown) => void } }
      ) => {
        res.status(401).json({ error: 'Unauthorized' });
      }
    );

    await withApp(async (baseUrl) => {
      const response = await fetch(
        `${baseUrl}/api/projects/${mockProjectDetail.id}/integrations-summary`
      );

      expect(response.status).toBe(401);
      await expect(response.json()).resolves.toEqual({ error: 'Unauthorized' });
    });

    expect(getProjectIntegrationsSummaryMock).not.toHaveBeenCalled();
  });

  it('returns forbidden when an actor cannot access the integrations summary', async () => {
    getProjectIntegrationsSummaryMock.mockRejectedValueOnce(
      new Error('Unauthorized project workspace access.')
    );

    await withApp(async (baseUrl) => {
      const response = await fetch(
        `${baseUrl}/api/projects/${mockProjectDetail.id}/integrations-summary`
      );

      expect(response.status).toBe(403);
      await expect(response.json()).resolves.toEqual({
        error: 'Unauthorized project workspace access.',
      });
    });
  });

  it('returns list of project members', async () => {
    const members = [
      {
        project_id: '33333333-3333-4333-8333-333333333333',
        user_id: '11111111-1111-4111-8111-111111111111',
        status: 'active',
        user: { name: 'Bob' },
      },
    ];
    listProjectMembersPrismaMock.mockResolvedValue(members);

    await withApp(async (baseUrl) => {
      const response = await fetch(
        `${baseUrl}/api/projects/33333333-3333-4333-8333-333333333333/members`
      );
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body.members).toEqual(members);
      expect(listProjectMembersPrismaMock).toHaveBeenCalledWith(
        '33333333-3333-4333-8333-333333333333',
        '11111111-1111-4111-8111-111111111111'
      );
    });
  });

  it.each(['/api/projects', '/api/v1/projects'])(
    'preserves the member-add contract at %s',
    async (mountPath) => {
      addMemberMock.mockResolvedValue(undefined);

      await withApp(async (baseUrl) => {
        const response = await fetch(
          `${baseUrl}${mountPath}/33333333-3333-4333-8333-333333333333/members`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              userId: '44444444-4444-4444-8444-444444444444',
            }),
          }
        );

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toEqual({ success: true });
      });

      expect(addMemberMock).toHaveBeenCalledWith(
        '11111111-1111-4111-8111-111111111111',
        '33333333-3333-4333-8333-333333333333',
        '44444444-4444-4444-8444-444444444444'
      );
    }
  );

  it('passes nested sprint configuration to project creation', async () => {
    enqueueCreateProjectMock.mockResolvedValue({
      accepted: true,
      message: 'Project creation started.',
      correlationId: 'corr-1',
    });
    const sprint = {
      name: 'Sprint Alpha',
      goal: 'Deliver the first increment',
      startDate: '2099-09-01',
      endDate: '2099-09-14',
    };

    await withApp(async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/projects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...validCreateBody, sprint }),
      });

      expect(response.status).toBe(202);
      expect(enqueueCreateProjectMock).toHaveBeenCalledWith(
        '11111111-1111-4111-8111-111111111111',
        expect.objectContaining({ sprint })
      );
    });
  });

  it('passes nested team configuration to project creation', async () => {
    enqueueCreateProjectMock.mockResolvedValue({
      accepted: true,
      message: 'Project creation started.',
      correlationId: 'corr-1',
    });
    const team = {
      name: 'Platform Team',
      description: null,
      manager_id: '22222222-2222-4222-8222-222222222222',
      tech_stack: 'TypeScript',
      status: 'active',
      member_ids: ['33333333-3333-4333-8333-333333333333'],
    };

    await withApp(async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/projects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...validCreateBody, team }),
      });

      expect(response.status).toBe(202);
      expect(enqueueCreateProjectMock).toHaveBeenCalledWith(
        '11111111-1111-4111-8111-111111111111',
        expect.objectContaining({ team })
      );
    });
  });

  it('rejects a whitespace-only initial team name before project creation', async () => {
    await withApp(async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/projects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...validCreateBody,
          team: {
            name: '  ',
            manager_id: '22222222-2222-4222-8222-222222222222',
          },
        }),
      });

      expect(response.status).toBe(400);
      expect(enqueueCreateProjectMock).not.toHaveBeenCalled();
    });
  });

  it('rejects both initial team membership formats with HTTP 400', async () => {
    await withApp(async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/projects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...validCreateBody,
          team: {
            name: 'Platform Team',
            manager_id: '22222222-2222-4222-8222-222222222222',
            member_ids: ['33333333-3333-4333-8333-333333333333'],
            members: [{ user_id: '44444444-4444-4444-8444-444444444444' }],
          },
        }),
      });

      expect(response.status).toBe(400);
      expect(enqueueCreateProjectMock).not.toHaveBeenCalled();
    });
  });

  it.each([
    'Team manager and members must be active users.',
    'Team manager must have an admin or manager role.',
  ])(
    'returns HTTP 400 for initial team validation error: %s',
    async (message) => {
      enqueueCreateProjectMock.mockRejectedValue(
        new ProjectTeamValidationError(message)
      );

      await withApp(async (baseUrl) => {
        const response = await fetch(`${baseUrl}/api/projects`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...validCreateBody,
            team: {
              name: 'Platform Team',
              manager_id: '22222222-2222-4222-8222-222222222222',
            },
          }),
        });
        const body = await response.json();

        expect(response.status).toBe(400);
        expect(body).toEqual({ error: message });
        expect(enqueueCreateProjectMock).toHaveBeenCalledOnce();
      });
    }
  );

  it('keeps unexpected project creation failures as HTTP 500', async () => {
    enqueueCreateProjectMock.mockRejectedValue(
      new Error('Database unavailable')
    );

    await withApp(async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/projects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validCreateBody),
      });

      expect(response.status).toBe(500);
    });
  });

  it('keeps project creation without sprint backward compatible', async () => {
    enqueueCreateProjectMock.mockResolvedValue({
      accepted: true,
      message: 'Project creation started.',
      correlationId: 'corr-1',
    });

    await withApp(async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/projects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validCreateBody),
      });

      expect(response.status).toBe(202);
      const [actorId, input] = enqueueCreateProjectMock.mock.calls[0]!;
      expect(actorId).toBe('11111111-1111-4111-8111-111111111111');
      expect(input).not.toHaveProperty('sprint');
      expect(input).not.toHaveProperty('team');
    });
  });

  it('accepts soft delete with HTTP 202', async () => {
    enqueueSoftDeleteProjectMock.mockResolvedValue({
      correlationId: 'corr-soft',
      message: 'Project archive started.',
    });

    await withApp(async (baseUrl) => {
      const response = await fetch(
        `${baseUrl}/api/projects/33333333-3333-4333-8333-333333333333/soft-delete`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            expectedUpdatedAt: '2026-08-25T12:00:00.000Z',
          }),
        }
      );

      expect(response.status).toBe(202);
      await expect(response.json()).resolves.toEqual({
        accepted: true,
        message: 'Project archive started.',
        correlationId: 'corr-soft',
      });
      expect(enqueueSoftDeleteProjectMock).toHaveBeenCalledWith(
        '11111111-1111-4111-8111-111111111111',
        '33333333-3333-4333-8333-333333333333',
        '2026-08-25T12:00:00.000Z'
      );
    });
  });

  it('accepts hard delete with HTTP 202', async () => {
    enqueueHardDeleteProjectMock.mockResolvedValue({
      correlationId: 'corr-hard',
      message: 'Project permanent delete started.',
    });

    await withApp(async (baseUrl) => {
      const response = await fetch(
        `${baseUrl}/api/projects/33333333-3333-4333-8333-333333333333`,
        { method: 'DELETE' }
      );

      expect(response.status).toBe(202);
      await expect(response.json()).resolves.toEqual({
        accepted: true,
        message: 'Project permanent delete started.',
        correlationId: 'corr-hard',
      });
      expect(enqueueHardDeleteProjectMock).toHaveBeenCalledWith(
        '11111111-1111-4111-8111-111111111111',
        '33333333-3333-4333-8333-333333333333'
      );
    });
  });

  it('rejects invalid nested sprint configuration before the service', async () => {
    await withApp(async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/projects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...validCreateBody,
          sprint: {
            name: 'Sprint Alpha',
            startDate: '2099-09-14',
            endDate: '2099-09-01',
          },
        }),
      });

      expect(response.status).toBe(400);
      expect(enqueueCreateProjectMock).not.toHaveBeenCalled();
    });
  });
});
