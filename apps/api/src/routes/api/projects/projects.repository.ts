import {
  USER_PROJECTION_WITH_ROLE,
  userRelationSelect,
  mapProjectRowForWire,
  projectSessionPostgrestSelect,
  type Database,
  projectListSelect,
  projectDetailSelect,
  projectMemberSelect,
  type ProjectListRow,
  type ProjectDetailRow,
  type ProjectMemberRow,
  type WorkItemType,
  WorkItemTypeEnum,
  buildDefaultProjectTypeDefs,
  resolveProjectHierarchy,
  type ProjectWorkItemTypeDef,
  type ActorProjectsSummary,
  projectPmExternalFromJiraKey,
  jiraIssueKeyFromPmExternal,
  projectVcExternalFromGithubRepo,
} from '@repo/types';
import { Prisma, ProjectStatus, RecordStatus } from '@repo/types/prisma';
import { withBusyRetry } from '@repo/db';
import type { SupabaseClient } from '@supabase/supabase-js';
import { prisma } from '../../../lib/prisma';
import {
  prismaAuditCreate,
  prismaAuditCreateWithoutStatus,
  prismaAuditUpdate,
  prismaLockTimestampRange,
  prismaOptionalDate,
} from '../../../lib/prisma-audit';
import { resolveOptimisticPrismaUpdate } from '../../../lib/optimistic-lock';
import { listAccessibleProjectIds } from '../../../lib/project-access';
import { insertSprint } from '../sprints/sprints.prisma';
import type {
  CreateProjectInput,
  ProjectMemberWithUser,
  ProjectRow,
  ProjectRowWithOwner,
  ProjectUpdateInput,
} from './projects.types';

export type {
  CreateProjectInput,
  ProjectMemberWithUser,
  ProjectRow,
  ProjectRowWithOwner,
  ProjectUpdateInput,
};
export type { UpdateProjectInput } from './projects.types';
export { withoutIntegrationSecrets } from '@repo/types';

export type ActiveProjectMember = {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly role: string;
};

function applyOptionalProjectIntegrations(
  patch: Record<string, unknown>,
  data: ProjectUpdateInput
): void {
  if (
    data.jira_project_key !== undefined ||
    data.jira_connection_id !== undefined
  ) {
    if (data.jira_connection_id !== undefined) {
      patch.pm_connection_id = data.jira_connection_id;
    }
    if (data.jira_project_key !== undefined) {
      patch.pm_external =
        projectPmExternalFromJiraKey(data.jira_project_key) ?? Prisma.DbNull;
    }
  }
  if (data.github_repo !== undefined) {
    patch.vc_external =
      projectVcExternalFromGithubRepo(data.github_repo) ?? Prisma.DbNull;
    if (!data.github_repo) {
      patch.vc_connection_id = null;
    }
  }
  if (data.github_connection_id !== undefined) {
    patch.vc_connection_id = data.github_connection_id;
  }
  if (data.figma_url !== undefined) patch.figma_url = data.figma_url;
  if (data.logo_url !== undefined) patch.logo_url = data.logo_url;
  if (data.cover_picture !== undefined) {
    patch.cover_picture = data.cover_picture;
  }
}

function buildProjectUpdateData(data: ProjectUpdateInput, actorId: string) {
  const patch: Record<string, unknown> = {
    ...prismaAuditUpdate(actorId),
  };

  if (data.name !== undefined) patch.name = data.name;
  if (data.key !== undefined) patch.key = data.key;
  if (data.description !== undefined) patch.description = data.description;
  if (data.status !== undefined) patch.status = data.status;
  if (data.start_date !== undefined) {
    patch.start_date = prismaOptionalDate(data.start_date);
  }
  if (data.end_date !== undefined) {
    patch.end_date = prismaOptionalDate(data.end_date);
  }
  if (data.owner_id !== undefined) patch.owner_id = data.owner_id;
  if (data.deleted_at !== undefined) {
    patch.deleted_at = prismaOptionalDate(data.deleted_at);
  }
  if (data.attributes_config !== undefined) {
    patch.attributes_config = data.attributes_config;
  }
  if (data.workflow_config !== undefined) {
    patch.workflow_config =
      data.workflow_config === null
        ? Prisma.DbNull
        : (data.workflow_config as Prisma.InputJsonValue);
  }

  applyOptionalProjectIntegrations(patch, data);
  return patch;
}

const PROJECT_MEMBER_USER_SELECT = userRelationSelect(
  'user',
  'project_members_user_id_fkey',
  USER_PROJECTION_WITH_ROLE
);

function unsafeCast<T>(val: unknown): T {
  return val as T;
}

type TypeRemovalStrategy = {
  type: WorkItemType;
  action: 'delete' | 'migrate';
  migrateTo?: WorkItemType;
};

type AffectedWorkItem = { id: string; type: string };

function assertValidMigrationTargets(
  strategies: TypeRemovalStrategy[],
  allowedTypes: WorkItemType[]
): void {
  for (const strategy of strategies) {
    if (strategy.action !== 'migrate') {
      continue;
    }
    const target = strategy.migrateTo;
    if (!target || !allowedTypes.includes(target)) {
      throw new Error(
        `Migration target for ${strategy.type} must be one of the remaining project types`
      );
    }
  }
}

function assertStrategiesCoverAffected(
  strategies: TypeRemovalStrategy[],
  affected: AffectedWorkItem[]
): void {
  const strategyByType = new Map(strategies.map((s) => [s.type, s]));
  const missingStrategies = [
    ...new Set(affected.map((item) => item.type as WorkItemType)),
  ].filter((type) => !strategyByType.has(type));
  if (missingStrategies.length > 0) {
    throw new Error(
      `Missing removal strategy for type(s): ${missingStrategies.join(', ')}`
    );
  }
}

async function detachLinksForAffectedItems(
  projectId: string,
  affectedIds: string[]
): Promise<number> {
  if (affectedIds.length === 0) {
    return 0;
  }
  // Detach first: clear parent links involving removed-type items so
  // migrate/delete cannot create invalid adjacency or type loops.
  const result = await prisma.work_items.updateMany({
    where: {
      project_id: projectId,
      parent_id: { not: null },
      OR: [{ id: { in: affectedIds } }, { parent_id: { in: affectedIds } }],
    },
    data: { parent_id: null },
  });
  return result.count;
}

async function applyTypeRemovalActions(
  strategies: TypeRemovalStrategy[],
  affected: AffectedWorkItem[]
): Promise<{ deletedCount: number; migratedCount: number }> {
  const results = await Promise.all(
    strategies.map(async (strategy) => {
      const ids = affected
        .filter((item) => item.type === strategy.type)
        .map((item) => item.id);
      if (ids.length === 0) {
        return { deletedCount: 0, migratedCount: 0 };
      }

      if (strategy.action === 'delete') {
        await prisma.notifications.deleteMany({
          where: { related_item_id: { in: ids } },
        });
        const deleted = await prisma.work_items.deleteMany({
          where: { id: { in: ids } },
        });
        return { deletedCount: deleted.count, migratedCount: 0 };
      }

      const migrated = await prisma.work_items.updateMany({
        where: { id: { in: ids } },
        data: { type: strategy.migrateTo! },
      });
      return { deletedCount: 0, migratedCount: migrated.count };
    })
  );

  return results.reduce(
    (totals, result) => ({
      deletedCount: totals.deletedCount + result.deletedCount,
      migratedCount: totals.migratedCount + result.migratedCount,
    }),
    { deletedCount: 0, migratedCount: 0 }
  );
}

async function pruneInvalidHierarchyLinks(
  projectId: string,
  allowedTypes: WorkItemType[],
  customHierarchy?: Record<string, string | null> | null,
  typeDefs?: ProjectWorkItemTypeDef[] | null
): Promise<number> {
  const { parentToChild } = resolveProjectHierarchy(
    allowedTypes,
    customHierarchy,
    typeDefs
  );
  const itemsWithParents = await prisma.work_items.findMany({
    where: {
      project_id: projectId,
      parent_id: { not: null },
    },
    select: {
      id: true,
      type: true,
      parent: { select: { type: true } },
    },
  });

  const invalidChildIds = itemsWithParents
    .filter((item) => {
      if (!item.parent) {
        return true;
      }
      return parentToChild[item.parent.type as WorkItemType] !== item.type;
    })
    .map((item) => item.id);

  if (invalidChildIds.length === 0) {
    return 0;
  }

  const unlinkResult = await prisma.work_items.updateMany({
    where: { id: { in: invalidChildIds } },
    data: { parent_id: null },
  });
  return unlinkResult.count;
}

export class ProjectsRepository {
  constructor(private readonly db: SupabaseClient<Database>) {}

  async listAccessibleProjectIds(actorId: string): Promise<string[]> {
    return listAccessibleProjectIds(this.db, actorId);
  }

  async listAccessibleSummaries(input: {
    accessibleIds: string[];
    status?: ProjectStatus;
    search?: string;
  }): Promise<ActorProjectsSummary[]> {
    const where: Prisma.projectsWhereInput = {
      id: { in: input.accessibleIds },
    };

    if (input.status === ProjectStatus.archived) {
      where.deleted_at = { not: null };
    } else {
      where.deleted_at = null;
    }

    const term = input.search?.trim();
    if (term) {
      where.OR = [
        { name: { contains: term, mode: 'insensitive' } },
        { key: { contains: term, mode: 'insensitive' } },
        { description: { contains: term, mode: 'insensitive' } },
      ];
    }

    try {
      const rows = await prisma.projects.findMany({
        where,
        select: {
          id: true,
          name: true,
          key: true,
          description: true,
          status: true,
        },
        orderBy: { name: 'asc' },
      });

      return rows.map((r) => ({
        id: r.id,
        name: r.name,
        key: r.key,
        description: r.description,
        status: r.status as ProjectStatus,
      }));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(
        'error. failed to list accessible project summaries:',
        message
      );
      throw new Error('Failed to list projects');
    }
  }

  async listPaginated(input: {
    accessibleIds: string[];
    filters: {
      status?: ProjectStatus;
      search?: string;
    };
    page: number;
    limit: number;
  }): Promise<{
    projects: (ProjectListRow & { team_count: number })[];
    totalCount: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const skip = (input.page - 1) * input.limit;
    const take = input.limit;

    const where: Prisma.projectsWhereInput = {
      id: { in: input.accessibleIds },
    };

    if (input.filters.status === ProjectStatus.archived) {
      where.deleted_at = { not: null };
    } else {
      where.deleted_at = null;
    }

    const term = input.filters.search?.trim();
    if (term) {
      where.OR = [
        { name: { contains: term, mode: 'insensitive' } },
        { key: { contains: term, mode: 'insensitive' } },
        { description: { contains: term, mode: 'insensitive' } },
      ];
    }

    try {
      const [projectRows, totalCount] = await Promise.all([
        prisma.projects.findMany({
          where,
          select: projectListSelect,
          orderBy: { created_at: 'desc' },
          skip,
          take,
        }),
        prisma.projects.count({ where }),
      ]);

      const projectIds = projectRows.map((p) => p.id);

      const teamCountsGroup = await prisma.teams.groupBy({
        by: ['project_id'],
        _count: { id: true },
        where: {
          project_id: { in: projectIds },
          status: { not: 'deleted' },
        },
      });

      const teamCountMap = new Map<string, number>();
      for (const group of teamCountsGroup) {
        if (group.project_id) {
          teamCountMap.set(group.project_id, group._count.id);
        }
      }

      const projects = projectRows.map((p) => ({
        ...p,
        team_count: teamCountMap.get(p.id) ?? 0,
      }));

      const totalPages = Math.ceil(totalCount / input.limit);

      return {
        projects,
        totalCount,
        page: input.page,
        limit: input.limit,
        totalPages,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('error. failed to list projects:', message);
      throw new Error('Failed to list projects');
    }
  }

  async getDetailById(projectId: string): Promise<ProjectDetailRow | null> {
    try {
      return await prisma.projects.findUnique({
        where: { id: projectId },
        select: projectDetailSelect,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('error. failed to get project detail:', message);
      throw new Error('Failed to get project');
    }
  }

  /**
   * Post-mutation / optimistic-lock row via Prisma (ISO dates, no secrets).
   */
  async getMutationRowById(id: string): Promise<ProjectRowWithOwner | null> {
    const row = await this.getDetailById(id);
    if (!row) {
      return null;
    }
    return mapProjectRowForWire({
      ...row,
      start_date: row.start_date
        ? row.start_date.toISOString().split('T')[0]!
        : null,
      end_date: row.end_date ? row.end_date.toISOString().split('T')[0]! : null,
      created_at: row.created_at.toISOString(),
      updated_at: row.updated_at.toISOString(),
      deleted_at: row.deleted_at?.toISOString() ?? null,
    }) as unknown as ProjectRowWithOwner;
  }

  async listMembersPrisma(projectId: string): Promise<ProjectMemberRow[]> {
    try {
      return await prisma.project_members.findMany({
        where: { project_id: projectId, status: RecordStatus.active },
        select: projectMemberSelect,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(
        'error. failed to list project members via prisma:',
        message
      );
      throw new Error('Failed to list project members');
    }
  }

  async listActiveBoardMembers(
    projectId: string
  ): Promise<ActiveProjectMember[]> {
    const memberships = await prisma.project_members.findMany({
      where: {
        project_id: projectId,
        status: RecordStatus.active,
        user: { active: true, membership_status: 'active' },
      },
      select: {
        user: { select: { id: true, name: true, email: true, role: true } },
      },
      orderBy: { user: { name: 'asc' } },
    });

    return memberships.map(({ user }) => user);
  }

  async listAll(): Promise<ProjectRowWithOwner[]> {
    // Explicit columns at runtime; `as '*'` satisfies supabase-js select typing.
    const { data, error } = await this.db
      .from('projects')
      .select(
        `${projectSessionPostgrestSelect}, owner:users!projects_owner_id_fkey(id, name, email)` as '*'
      )
      .order('created_at', { ascending: false });

    if (error) {
      console.error('error. failed to list projects:', error.message);
      throw new Error('Failed to list projects');
    }

    return unsafeCast<ProjectRowWithOwner[]>(
      (data ?? []).map((row) => mapProjectRowForWire(row))
    );
  }

  async findByKey(key: string, excludeId?: string): Promise<ProjectRow | null> {
    let query = this.db
      .from('projects')
      .select(projectSessionPostgrestSelect as '*')
      .eq('key', key);
    if (excludeId) {
      query = query.neq('id', excludeId);
    }
    const { data, error } = await query.maybeSingle();
    if (error) {
      console.error('error. failed to find project by key:', error.message);
      throw new Error('Failed to find duplicate project key');
    }
    if (!data) {
      return null;
    }
    return unsafeCast<ProjectRow | null>(mapProjectRowForWire(data));
  }

  async findById(id: string): Promise<ProjectRowWithOwner | null> {
    const { data, error } = await this.db
      .from('projects')
      .select(
        `${projectSessionPostgrestSelect}, owner:users!projects_owner_id_fkey(id, name, email)` as '*'
      )
      .eq('id', id)
      .maybeSingle();

    if (error) {
      console.error('error. failed to find project by id:', error.message);
      throw new Error('Failed to find project');
    }
    if (!data) {
      return null;
    }
    return unsafeCast<ProjectRowWithOwner | null>(mapProjectRowForWire(data));
  }

  async listPendingMemberInvitations(
    projectId: string
  ): Promise<
    { id: string; project_id: string; email: string; created_at: Date }[]
  > {
    return await prisma.project_member_invitations.findMany({
      where: { project_id: projectId, status: 'pending' },
      select: {
        id: true,
        project_id: true,
        email: true,
        created_at: true,
      },
      orderBy: { email: 'asc' },
    });
  }

  async upsertMemberInvitation(
    projectId: string,
    email: string,
    actorId: string
  ): Promise<void> {
    await prisma.project_member_invitations.upsert({
      where: {
        project_id_email: { project_id: projectId, email },
      },
      create: {
        project_id: projectId,
        email,
        status: 'pending',
        created_by: actorId,
        updated_by: actorId,
      },
      update: {
        status: 'pending',
        updated_by: actorId,
      },
    });
  }

  async revokeMemberInvitation(
    projectId: string,
    invitationId: string,
    actorId: string
  ): Promise<boolean> {
    const result = await prisma.project_member_invitations.updateMany({
      where: {
        id: invitationId,
        project_id: projectId,
        status: 'pending',
      },
      data: {
        status: 'revoked',
        updated_by: actorId,
      },
    });
    return result.count === 1;
  }

  async listMembers(projectId: string): Promise<ProjectMemberWithUser[]> {
    const { data, error } = await this.db
      .from('project_members')
      .select(`*, ${PROJECT_MEMBER_USER_SELECT}`)
      .eq('project_id', projectId)
      .eq('status', 'active');

    if (error) {
      console.error('error. failed to list project members:', error.message);
      throw new Error('Failed to list project members');
    }

    return unsafeCast<ProjectMemberWithUser[]>(data);
  }

  /** Active project memberships for a user (project ids only). */
  async listActiveMemberProjectIds(userId: string): Promise<string[]> {
    const rows = await prisma.project_members.findMany({
      where: { user_id: userId, status: 'active' },
      select: { project_id: true },
    });
    return rows.map((row) => row.project_id);
  }

  async addMember(
    projectId: string,
    userId: string,
    actorId: string
  ): Promise<boolean> {
    const result = await prisma.project_members.createMany({
      data: [
        {
          project_id: projectId,
          user_id: userId,
          ...prismaAuditCreate(actorId),
        },
      ],
      skipDuplicates: true,
    });
    return result.count === 1;
  }

  /**
   * Idempotent: insert project_members for owner when missing.
   * Used after ownership reassignment (create inserts inside its transaction).
   */
  async ensureOwnerIsMember(
    projectId: string,
    ownerId: string,
    actorId: string
  ): Promise<void> {
    const existing = await prisma.project_members.findUnique({
      where: {
        project_id_user_id: { project_id: projectId, user_id: ownerId },
      },
      select: { user_id: true },
    });
    if (existing) {
      return;
    }
    await this.addMember(projectId, ownerId, actorId);
  }

  async removeMember(projectId: string, userId: string): Promise<void> {
    const { data: projectTeams, error: teamsError } = await this.db
      .from('teams')
      .select('id')
      .eq('project_id', projectId);

    if (teamsError) {
      console.error(
        'error. failed to list project teams for member removal:',
        teamsError.message
      );
      throw new Error('Failed to remove project member team assignments');
    }

    const teamIds = (projectTeams ?? []).map((team) => team.id);

    if (teamIds.length > 0) {
      await prisma.team_members.updateMany({
        where: { team_id: { in: teamIds }, reporting_line: userId },
        data: { reporting_line: null },
      });
      await prisma.team_members.deleteMany({
        where: { team_id: { in: teamIds }, user_id: userId },
      });
    }

    await prisma.project_members.deleteMany({
      where: { project_id: projectId, user_id: userId },
    });
  }

  async create(data: CreateProjectInput, actorId: string): Promise<ProjectRow> {
    const created = await withBusyRetry(
      () =>
        prisma.$transaction(
          async (tx) => {
            const project = await tx.projects.create({
              data: {
                name: data.name,
                key: data.key,
                description: data.description,
                status: data.status,
                start_date: prismaOptionalDate(data.start_date) ?? null,
                end_date: prismaOptionalDate(data.end_date) ?? null,
                owner_id: data.owner_id,
                pm_connection_id: data.jira_connection_id ?? null,
                pm_external:
                  projectPmExternalFromJiraKey(data.jira_project_key) ??
                  Prisma.DbNull,
                vc_connection_id: data.github_repo
                  ? (data.github_connection_id ?? null)
                  : null,
                vc_external:
                  projectVcExternalFromGithubRepo(data.github_repo) ??
                  Prisma.DbNull,
                figma_url: data.figma_url ?? null,
                logo_url: data.logo_url ?? null,
                cover_picture: data.cover_picture ?? null,
                attributes_config:
                  (data.attributes_config as Prisma.InputJsonValue) ?? null,
                workflow_config:
                  (data.workflow_config as Prisma.InputJsonValue) ?? null,
                deleted_at: null,
                ...prismaAuditCreateWithoutStatus(actorId),
              },
            });

            // Owner (manager) is always a project member so ACL and Members UI stay
            // consistent. The creating admin is also a member when they are not the
            // owner, so they keep workspace access under membership-scoped ACL.
            type InitialTeamMember = {
              user_id: string;
              capacity?: number | null;
              allocation?: number | null;
            };

            const initialTeamMembers: InitialTeamMember[] =
              data.team?.members ??
              data.team?.member_ids?.map((user_id: string) => ({
                user_id,
                capacity: null,
                allocation: null,
              })) ??
              [];

            const uniqueTeamMembers = [
              ...new Map<string, InitialTeamMember>(
                initialTeamMembers.map((member) => [member.user_id, member])
              ).values(),
            ];

            const memberUserIds: string[] = [
              ...new Set<string>([
                data.owner_id,
                actorId,
                ...(data.member_ids ?? []),
                ...(data.team ? [data.team.manager_id] : []),
                ...uniqueTeamMembers.map((member) => member.user_id),
              ]),
            ];

            await tx.project_members.createMany({
              data: memberUserIds.map((userId) => ({
                project_id: project.id,
                user_id: userId,
                ...prismaAuditCreate(actorId),
              })),
            });

            const inviteEmails = data.invite_emails ?? [];
            if (inviteEmails.length > 0) {
              await tx.project_member_invitations.createMany({
                data: inviteEmails.map((email) => ({
                  project_id: project.id,
                  email,
                  status: 'pending',
                  created_by: actorId,
                  updated_by: actorId,
                })),
                skipDuplicates: true,
              });
            }

            if (data.team) {
              const team = await tx.teams.create({
                data: {
                  name: data.team.name,
                  description: data.team.description ?? null,
                  manager_id: data.team.manager_id,
                  project_id: project.id,
                  tech_stack: data.team.tech_stack ?? null,
                  status: data.team.status ?? RecordStatus.active,
                  ...prismaAuditCreateWithoutStatus(actorId),
                },
              });

              if (uniqueTeamMembers.length > 0) {
                await tx.team_members.createMany({
                  data: uniqueTeamMembers.map((member) => ({
                    team_id: team.id,
                    user_id: member.user_id,
                    capacity: member.capacity ?? null,
                    allocation: member.allocation ?? null,
                    status: RecordStatus.active,
                    created_by: actorId,
                    updated_by: actorId,
                  })),
                });
              }
            }

            if (data.sprint) {
              await insertSprint(tx, {
                ...data.sprint,
                projectId: project.id,
                createdBy: actorId,
              });
            }

            if (
              data.integration_bindings &&
              data.integration_bindings.length > 0
            ) {
              await tx.project_integration_bindings.createMany({
                data: data.integration_bindings.map((binding) => ({
                  project_id: project.id,
                  integration_id: binding.integration_id,
                  is_default_for_project: binding.is_default_for_project,
                  created_by: actorId,
                  updated_by: actorId,
                })),
              });
            }

            return project;
          },
          {
            // Prisma default maxWait (2s) is too aggressive under adapter-pg load
            // (alice#562 / prisma#27990).
            maxWait: 10_000,
            timeout: 15_000,
          }
        ),
      {
        onRetry: (attempt) => {
          console.warn(
            `warn. project create transaction busy; retrying (attempt ${attempt})`
          );
        },
      }
    );

    const row = await this.getMutationRowById(created.id);
    if (!row) {
      throw new Error('Database insertion failed');
    }
    return row;
  }

  async update(
    id: string,
    data: ProjectUpdateInput,
    actorId: string,
    expectedUpdatedAt: string
  ): Promise<ProjectRow> {
    const { count } = await prisma.projects.updateMany({
      where: { id, updated_at: prismaLockTimestampRange(expectedUpdatedAt) },
      data: buildProjectUpdateData(data, actorId),
    });

    return resolveOptimisticPrismaUpdate({
      count,
      fetchUpdated: () => this.getMutationRowById(id),
      fetchCurrent: () => this.getMutationRowById(id),
      notFoundMessage: 'Project not found',
    });
  }

  async delete(id: string): Promise<void> {
    await prisma.projects.deleteMany({ where: { id } });
  }

  /**
   * Preview work items (active + archived) for types about to be removed from
   * a project's allowed set. Caps rows per type for the conflict UI.
   */
  async previewWorkItemTypeRemoval(
    projectId: string,
    removedTypes: WorkItemType[],
    keptTypes: WorkItemType[],
    customHierarchy?: Record<string, string | null> | null,
    previewLimitPerType = 100,
    typeDefs?: ProjectWorkItemTypeDef[] | null
  ): Promise<{
    groups: Array<{
      type: WorkItemType;
      count: number;
      childSlotParents: WorkItemType[];
      items: Array<{
        id: string;
        title: string;
        type: WorkItemType;
        status: string;
        record_status: string;
        parent_id: string | null;
        parent_title: string | null;
        jira_issue_key: string | null;
      }>;
    }>;
    totalAffected: number;
  }> {
    if (removedTypes.length === 0) {
      return { groups: [], totalAffected: 0 };
    }

    const hierarchyTypes = [...keptTypes, ...removedTypes];
    const { parentToChild } = resolveProjectHierarchy(
      hierarchyTypes,
      customHierarchy,
      typeDefs ?? buildDefaultProjectTypeDefs(hierarchyTypes)
    );

    const items = await prisma.work_items.findMany({
      where: {
        project_id: projectId,
        type: { in: removedTypes },
      },
      select: {
        id: true,
        title: true,
        type: true,
        status: true,
        record_status: true,
        parent_id: true,
        pm_external: true,
        parent: { select: { id: true, title: true } },
      },
      orderBy: [{ type: 'asc' }, { title: 'asc' }],
    });

    const groups = removedTypes.map((type) => {
      const typed = items.filter((item) => item.type === type);
      const childSlotParents = keptTypes.filter(
        (parent) => parentToChild[parent] === type
      );
      return {
        type,
        count: typed.length,
        childSlotParents,
        items: typed.slice(0, previewLimitPerType).map((item) => ({
          id: item.id,
          title: item.title,
          type: item.type as WorkItemType,
          status: item.status,
          record_status: item.record_status,
          parent_id: item.parent_id,
          parent_title: item.parent?.title ?? null,
          jira_issue_key: jiraIssueKeyFromPmExternal(item.pm_external),
        })),
      };
    });

    return {
      groups,
      totalAffected: items.length,
    };
  }

  /**
   * Detach hierarchy links, then delete or migrate items for removed types.
   * Replaces silent Issue fallback.
   */
  async applyWorkItemTypeRemovalStrategies(
    projectId: string,
    allowedTypes: WorkItemType[],
    strategies: TypeRemovalStrategy[],
    customHierarchy?: Record<string, string | null> | null,
    typeDefs?: ProjectWorkItemTypeDef[] | null
  ): Promise<{
    detachedCount: number;
    deletedCount: number;
    migratedCount: number;
  }> {
    assertValidMigrationTargets(strategies, allowedTypes);

    const removedTypes = strategies.map((s) => s.type);
    const affected = await prisma.work_items.findMany({
      where: {
        project_id: projectId,
        type: { in: removedTypes },
      },
      select: { id: true, type: true },
    });

    assertStrategiesCoverAffected(strategies, affected);

    const affectedIds = affected.map((item) => item.id);
    let detachedCount = await detachLinksForAffectedItems(
      projectId,
      affectedIds
    );

    const { deletedCount, migratedCount } = await applyTypeRemovalActions(
      strategies,
      affected
    );

    const defs = typeDefs ?? buildDefaultProjectTypeDefs(allowedTypes);
    detachedCount += await pruneInvalidHierarchyLinks(
      projectId,
      allowedTypes,
      customHierarchy,
      defs
    );

    return { detachedCount, deletedCount, migratedCount };
  }

  /** @deprecated Prefer {@link applyWorkItemTypeRemovalStrategies}. */
  async migrateWorkItemTypesAndPruneHierarchy(
    projectId: string,
    allowedTypes: WorkItemType[],
    customHierarchy?: Record<string, string | null> | null
  ): Promise<{ migratedCount: number; unlinkedCount: number }> {
    const fallbackType: WorkItemType = allowedTypes.includes(
      WorkItemTypeEnum.Issue
    )
      ? WorkItemTypeEnum.Issue
      : (allowedTypes.at(-1) ?? WorkItemTypeEnum.Issue);

    const workItemsToMigrate = await prisma.work_items.findMany({
      where: {
        project_id: projectId,
        type: { notIn: allowedTypes },
      },
      select: { id: true, type: true },
    });

    const typesToMigrate = [
      ...new Set(workItemsToMigrate.map((item) => item.type as WorkItemType)),
    ];

    if (typesToMigrate.length === 0) {
      const prune = await this.applyWorkItemTypeRemovalStrategies(
        projectId,
        allowedTypes,
        [],
        customHierarchy
      );
      return {
        migratedCount: 0,
        unlinkedCount: prune.detachedCount,
      };
    }

    const result = await this.applyWorkItemTypeRemovalStrategies(
      projectId,
      allowedTypes,
      typesToMigrate.map((type) => ({
        type,
        action: 'migrate' as const,
        migrateTo: fallbackType,
      })),
      customHierarchy
    );

    return {
      migratedCount: result.migratedCount,
      unlinkedCount: result.detachedCount,
    };
  }

  async linkImportedJiraParents(
    projectId: string,
    issues: { key: string; parentKey?: string | null }[],
    hierarchy?: Record<string, string | null> | null,
    allowedTypes?: WorkItemType[] | null,
    typeDefs?: ProjectWorkItemTypeDef[] | null
  ): Promise<void> {
    const allWorkItems = await prisma.work_items.findMany({
      where: { project_id: projectId },
      select: { id: true, pm_external: true, parent_id: true, type: true },
    });

    const keyToItemMap = new Map<string, (typeof allWorkItems)[number]>();
    for (const item of allWorkItems) {
      const issueKey = jiraIssueKeyFromPmExternal(item.pm_external);
      if (issueKey) {
        keyToItemMap.set(issueKey, item);
      }
    }

    const defs =
      typeDefs ??
      (allowedTypes && allowedTypes.length > 0
        ? buildDefaultProjectTypeDefs(allowedTypes)
        : null);
    const { parentToChild } = resolveProjectHierarchy(
      allowedTypes,
      hierarchy,
      defs
    );

    const parentLinkUpdates: { childId: string; parentId: string }[] = [];
    for (const issue of issues) {
      if (!issue.parentKey) {
        continue;
      }
      const childItem = keyToItemMap.get(issue.key);
      const parentItem = keyToItemMap.get(issue.parentKey);
      if (!childItem || !parentItem) {
        continue;
      }

      const allowedChildForParent =
        parentToChild[parentItem.type as WorkItemType];
      const isAllowedHierarchy = allowedChildForParent === childItem.type;
      const needsUpdate = childItem.parent_id !== parentItem.id;

      if (isAllowedHierarchy && needsUpdate) {
        parentLinkUpdates.push({
          childId: childItem.id,
          parentId: parentItem.id,
        });
      }
    }

    await Promise.all(
      parentLinkUpdates.map((update) =>
        prisma.work_items.update({
          where: { id: update.childId },
          data: { parent_id: update.parentId },
        })
      )
    );
  }
}
