import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildDefaultProjectTypeDefs,
  projectIntegrationsSummarySchema,
} from '@repo/types';
import {
  createProjectSchema,
  updateProjectSchema,
} from '../../src/routes/api/projects/projects.schemas';

const validCreateInput = {
  name: 'Alice Project',
  key: 'ALICE',
  description: 'A description',
  owner_id: '11111111-1111-4111-8111-111111111111',
  start_date: '2026-08-25',
  end_date: '2026-08-30',
  status: 'active' as const,
};

const validBoardConfig = {
  version: '1',
  columns: [
    { id: 'new', name: 'New', status: 'New' },
    { id: 'todo', name: 'Ready', status: 'ToDo' },
    { id: 'doing', name: 'Doing', status: 'InProgress' },
    { id: 'testing', name: 'Testing', status: 'Testing' },
    { id: 'done', name: 'Done', status: 'Done' },
  ],
};

const validTeam = {
  name: 'Platform Team',
  description: null,
  manager_id: '22222222-2222-4222-8222-222222222222',
  tech_stack: 'TypeScript',
  status: 'active' as const,
  member_ids: ['33333333-3333-4333-8333-333333333333'],
};

const validIntegrationsSummary = {
  project_id: '11111111-1111-4111-8111-111111111111',
  source_control: {
    provider: 'github' as const,
    connected: true,
    repo: 'acme/alice',
    connection_id: '22222222-2222-4222-8222-222222222222',
  },
  project_management: {
    provider: 'jira' as const,
    connected: true,
    project_key: 'ALICE',
    connection_id: '33333333-3333-4333-8333-333333333333',
    site_url: 'https://acme.atlassian.net',
  },
  design: {
    figma: {
      connected: true,
      url: 'https://www.figma.com/design/file-1/Alice',
    },
  },
  ai_agents: {
    binding_count: 0,
    default_integration_id: null,
  },
};

describe('projects schemas', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-25T12:00:00.000Z'));
  });

  describe('createProjectSchema', () => {
    it('accepts valid input', () => {
      const parsed = createProjectSchema.safeParse(validCreateInput);
      expect(parsed.success).toBe(true);
    });

    it('accepts workflow config in the create contract', () => {
      const typeKeys = ['Epic', 'Story', 'Task', 'Issue'] as const;
      const parsed = createProjectSchema.safeParse({
        ...validCreateInput,
        workflow_config: {
          work_item_types: [...typeKeys],
        },
      });
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.workflow_config).toEqual({
          work_item_types: buildDefaultProjectTypeDefs(typeKeys),
        });
      }
    });

    it('accepts UUID catalog keys and unique display names', () => {
      const customKey = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
      const parsed = createProjectSchema.safeParse({
        ...validCreateInput,
        workflow_config: {
          work_item_types: [
            {
              key: 'Epic',
              name: 'Epic',
              icon: 'layers',
              level: 0,
            },
            {
              key: customKey,
              name: 'Initiative',
              icon: 'trophy',
              color: '#123456',
              level: 1,
            },
          ],
        },
      });
      expect(parsed.success).toBe(true);
    });

    it('rejects duplicate type display names (case-insensitive)', () => {
      const parsed = createProjectSchema.safeParse({
        ...validCreateInput,
        workflow_config: {
          work_item_types: [
            {
              key: 'Epic',
              name: 'Story',
              icon: 'layers',
              level: 0,
            },
            {
              key: 'Story',
              name: ' story ',
              icon: 'bookmark',
              level: 1,
            },
          ],
        },
      });
      expect(parsed.success).toBe(false);
      if (!parsed.success) {
        expect(
          parsed.error.issues.some((issue) =>
            issue.message.includes('Type names must be unique')
          )
        ).toBe(true);
      }
    });

    it('accepts valid nested sprint configuration', () => {
      const parsed = createProjectSchema.safeParse({
        ...validCreateInput,
        sprint: {
          name: 'Sprint 1',
          goal: 'Ship the first increment',
          startDate: '2026-09-01',
          endDate: '2026-09-14',
        },
      });

      expect(parsed.success).toBe(true);
    });

    it('accepts valid nested team and sprint configuration', () => {
      const parsed = createProjectSchema.safeParse({
        ...validCreateInput,
        team: validTeam,
        sprint: {
          name: 'Sprint 1',
          goal: null,
          startDate: '2026-09-01',
          endDate: '2026-09-14',
        },
      });

      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.team).toEqual(validTeam);
      }
    });

    it.each([
      { team: { ...validTeam, name: '' }, label: 'missing name' },
      { team: { ...validTeam, name: 'A' }, label: 'short name' },
      { team: { ...validTeam, name: '  ' }, label: 'whitespace-only name' },
      {
        team: { ...validTeam, name: ' A ' },
        label: 'short name after trimming',
      },
      {
        team: { ...validTeam, manager_id: undefined },
        label: 'missing manager',
      },
    ])('rejects initial team with $label', ({ team }) => {
      const parsed = createProjectSchema.safeParse({
        ...validCreateInput,
        team,
      });

      expect(parsed.success).toBe(false);
    });

    it('normalizes an initial team name before project creation', () => {
      const parsed = createProjectSchema.safeParse({
        ...validCreateInput,
        team: { ...validTeam, name: '  Development  ' },
      });

      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.team?.name).toBe('Development');
      }
    });

    it('accepts initial team members supplied as member_ids', () => {
      const parsed = createProjectSchema.safeParse({
        ...validCreateInput,
        team: validTeam,
      });

      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.team?.member_ids).toEqual(validTeam.member_ids);
      }
    });

    it('accepts initial team members supplied as detailed members', () => {
      const members = [
        {
          user_id: '33333333-3333-4333-8333-333333333333',
          capacity: 40,
          allocation: 100,
        },
      ];
      const parsed = createProjectSchema.safeParse({
        ...validCreateInput,
        team: {
          ...validTeam,
          member_ids: undefined,
          members,
        },
      });

      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.team?.members).toEqual(members);
      }
    });

    it('rejects an initial team containing both membership formats', () => {
      const parsed = createProjectSchema.safeParse({
        ...validCreateInput,
        team: {
          ...validTeam,
          members: [{ user_id: '44444444-4444-4444-8444-444444444444' }],
        },
      });

      expect(parsed.success).toBe(false);
      if (!parsed.success) {
        expect(parsed.error.issues).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              path: ['team', 'members'],
              message: 'Provide either member_ids or members, not both.',
            }),
          ])
        );
      }
    });

    it('rejects invalid nested sprint configuration', () => {
      const invalidSprints = [
        {
          name: '',
          startDate: '2026-09-01',
          endDate: '2026-09-14',
        },
        {
          name: 'x'.repeat(201),
          startDate: '2026-09-01',
          endDate: '2026-09-14',
        },
        {
          name: 'Sprint 1',
          startDate: '09/01/2026',
          endDate: '2026-09-14',
        },
        {
          name: 'Sprint 1',
          startDate: '2026-09-14',
          endDate: '2026-09-01',
        },
      ];

      for (const sprint of invalidSprints) {
        expect(
          createProjectSchema.safeParse({ ...validCreateInput, sprint }).success
        ).toBe(false);
      }
    });

    it('does not accept a projectId in nested sprint configuration', () => {
      const parsed = createProjectSchema.safeParse({
        ...validCreateInput,
        sprint: {
          name: 'Sprint 1',
          projectId: '33333333-3333-4333-8333-333333333333',
          startDate: '2026-09-01',
          endDate: '2026-09-14',
        },
      });

      expect(parsed.success).toBe(false);
    });

    it('rejects end_date in the past', () => {
      const parsed = createProjectSchema.safeParse({
        ...validCreateInput,
        start_date: null,
        end_date: '2026-08-24',
      });
      expect(parsed.success).toBe(false);
      if (!parsed.success) {
        expect(parsed.error.issues[0]?.message).toBe(
          'End date cannot be a past date.'
        );
      }
    });

    it('rejects end_date before start_date', () => {
      const parsed = createProjectSchema.safeParse({
        ...validCreateInput,
        start_date: '2026-08-28',
        end_date: '2026-08-27',
      });
      expect(parsed.success).toBe(false);
      if (!parsed.success) {
        expect(parsed.error.issues[0]?.message).toBe(
          'End date must be on or after the start date.'
        );
      }
    });

    it('allows end_date on the start_date', () => {
      const parsed = createProjectSchema.safeParse({
        ...validCreateInput,
        start_date: '2026-08-28',
        end_date: '2026-08-28',
      });
      expect(parsed.success).toBe(true);
    });

    it('rejects start_date in the past', () => {
      const parsed = createProjectSchema.safeParse({
        ...validCreateInput,
        start_date: '2026-08-24',
      });
      expect(parsed.success).toBe(false);
      if (!parsed.success) {
        expect(parsed.error.issues[0]?.message).toBe(
          'Start date cannot be a past date.'
        );
      }
    });
  });

  describe('updateProjectSchema', () => {
    it('accepts a valid workflow config', () => {
      expect(
        updateProjectSchema.safeParse({
          workflow_config: validBoardConfig,
          expectedUpdatedAt: '2026-08-25T12:00:00.000Z',
        }).success
      ).toBe(true);
    });

    it('accepts null workflow config for reset', () => {
      expect(
        updateProjectSchema.safeParse({
          workflow_config: null,
          expectedUpdatedAt: '2026-08-25T12:00:00.000Z',
        }).success
      ).toBe(true);
    });

    it('rejects an invalid workflow config', () => {
      expect(
        updateProjectSchema.safeParse({
          workflow_config: {
            ...validBoardConfig,
            columns: validBoardConfig.columns.slice(1),
          },
          expectedUpdatedAt: '2026-08-25T12:00:00.000Z',
        }).success
      ).toBe(false);
    });

    it('accepts partial valid input', () => {
      const parsed = updateProjectSchema.safeParse({
        name: 'New Name',
        expectedUpdatedAt: '2026-08-25T12:00:00.000Z',
      });
      expect(parsed.success).toBe(true);
    });

    it('allows past end_date on update', () => {
      const parsed = updateProjectSchema.safeParse({
        end_date: '2026-08-24',
        expectedUpdatedAt: '2026-08-25T12:00:00.000Z',
      });
      expect(parsed.success).toBe(true);
    });

    it('allows past start_date on update', () => {
      const parsed = updateProjectSchema.safeParse({
        start_date: '2026-08-24',
        expectedUpdatedAt: '2026-08-25T12:00:00.000Z',
      });
      expect(parsed.success).toBe(true);
    });

    it('rejects end_date before start_date on update', () => {
      const parsed = updateProjectSchema.safeParse({
        start_date: '2026-08-28',
        end_date: '2026-08-27',
        expectedUpdatedAt: '2026-08-25T12:00:00.000Z',
      });
      expect(parsed.success).toBe(false);
      if (!parsed.success) {
        expect(parsed.error.issues[0]?.message).toBe(
          'End date must be on or after the start date.'
        );
      }
    });

    it('accepts github_connection_id on update', () => {
      const parsed = updateProjectSchema.safeParse({
        github_repo: 'acme/alice',
        github_connection_id: '11111111-1111-4111-8111-111111111111',
        expectedUpdatedAt: '2026-08-25T12:00:00.000Z',
      });
      expect(parsed.success).toBe(true);
    });

    it.each([
      'https://www.figma.com/design/file-1/Alice',
      'https://figma.com/proto/file-2/Alice',
      'https://www.figma.com/board/file-3/Alice',
    ])('accepts a valid Figma project URL: %s', (figmaUrl) => {
      const parsed = updateProjectSchema.safeParse({
        figma_url: figmaUrl,
        expectedUpdatedAt: '2026-08-25T12:00:00.000Z',
      });
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.figma_url).toBe(figmaUrl);
      }
    });

    it.each([
      // eslint-disable-next-line sonarjs/no-clear-text-protocols -- verifies HTTPS is required
      'http://www.figma.com/design/file-1/Alice',
      'https://example.com/design/file-1/Alice',
      'https://www.figma.com/',
      'not-a-url',
    ])('rejects an invalid Figma project URL: %s', (figmaUrl) => {
      expect(
        updateProjectSchema.safeParse({
          figma_url: figmaUrl,
          expectedUpdatedAt: '2026-08-25T12:00:00.000Z',
        }).success
      ).toBe(false);
    });

    it('accepts null to remove a Figma project URL', () => {
      expect(
        updateProjectSchema.safeParse({
          figma_url: null,
          expectedUpdatedAt: '2026-08-25T12:00:00.000Z',
        }).success
      ).toBe(true);
    });
  });

  describe('createProjectSchema github_connection_id', () => {
    it('accepts optional github_connection_id with a repo', () => {
      const parsed = createProjectSchema.safeParse({
        ...validCreateInput,
        github_repo: 'acme/alice',
        github_connection_id: '11111111-1111-4111-8111-111111111111',
      });
      expect(parsed.success).toBe(true);
    });
  });

  describe('projectIntegrationsSummarySchema', () => {
    it('accepts a validated Jira site URL in the summary contract', () => {
      const parsed = projectIntegrationsSummarySchema.parse(
        validIntegrationsSummary
      );

      expect(parsed.project_management.site_url).toBe(
        'https://acme.atlassian.net'
      );
    });

    it('defaults an omitted Jira site URL to null for older API responses', () => {
      const olderProjectManagement = {
        provider: validIntegrationsSummary.project_management.provider,
        connected: validIntegrationsSummary.project_management.connected,
        project_key: validIntegrationsSummary.project_management.project_key,
        connection_id:
          validIntegrationsSummary.project_management.connection_id,
      };

      const parsed = projectIntegrationsSummarySchema.parse({
        ...validIntegrationsSummary,
        project_management: olderProjectManagement,
      });

      expect(parsed.project_management.site_url).toBeNull();
    });
  });
});
